from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.accounts import router as account_router
from app.api.instances import router as instance_router
from app.api.jobs import router as job_router
from app.api.metadata import router as metadata_router
from app.api.keypairs import router as keypair_router
from app.core.config import settings
from app.core.database import init_db
from app.tasks.sync_runner import fail_interrupted_sync_jobs


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    fail_interrupted_sync_jobs()
    yield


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
