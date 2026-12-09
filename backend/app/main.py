from contextlib import asynccontextmanager
import os
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.api.accounts import router as account_router
from app.api.instances import router as instance_router
from app.api.jobs import router as job_router
from app.api.metadata import router as metadata_router
from app.api.keypairs import router as keypair_router
from app.core.config import settings
from app.core.database import init_db
from app.tasks.sync_runner import fail_interrupted_sync_jobs

DEFAULT_STATIC_DIR = Path(__file__).resolve().parents[1] / "static"


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    fail_interrupted_sync_jobs()
    yield


def mount_spa_static(target_app: FastAPI, static_dir: Path) -> bool:
    index_file = static_dir / "index.html"
    if not index_file.is_file():
        return False

    resolved_root = static_dir.resolve()
    assets_dir = resolved_root / "assets"
    if assets_dir.is_dir():
        target_app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="spa-assets")

    @target_app.get("/", include_in_schema=False)
    def serve_spa_index():
        return FileResponse(resolved_root / "index.html")

    @target_app.get("/{full_path:path}", include_in_schema=False)
    def serve_spa_fallback(full_path: str):
        if full_path == "api" or full_path.startswith(("api/", "docs", "redoc", "openapi.json", "healthz")):
            raise HTTPException(status_code=404, detail="Not Found")
        candidate = (resolved_root / full_path).resolve()
        if resolved_root in candidate.parents and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(resolved_root / "index.html")

    return True


app = FastAPI(title=settings.app_name, lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(account_router)
app.include_router(instance_router)
app.include_router(job_router)
app.include_router(metadata_router)
app.include_router(keypair_router)


@app.get("/healthz")
def healthz():
    return {"ok": True}


mount_spa_static(app, Path(os.getenv("STATIC_DIR", str(DEFAULT_STATIC_DIR))))
