import json

from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session

from app.core.database import get_session
from app.core.security import require_api_key
from app.schemas.common import format_utc_iso
from app.services.jobs import list_jobs, list_audits, get_job

router = APIRouter(prefix="/api/v1/jobs", tags=["jobs"], dependencies=[Depends(require_api_key)])


def _job_to_dict(x) -> dict:
    result = x.result_payload
    if isinstance(result, str):
        try:
            result = json.loads(result or "{}")
        except json.JSONDecodeError:
            result = {}
    request = getattr(x, "request_payload", "{}")
    if isinstance(request, str):
        try:
            request = json.loads(request or "{}")
        except json.JSONDecodeError:
            request = {}
    return {
        "id": x.id,
        "provider": x.provider,
        "action": x.action,
        "target_type": x.target_type,
        "target_id": x.target_id,
        "status": x.status,
        "request": request,
        "result": result,
        "result_payload": x.result_payload,
        "error_message": x.error_message or "",
        "created_at": format_utc_iso(getattr(x, "created_at", None)),
        "updated_at": format_utc_iso(getattr(x, "updated_at", None)),
    }


@router.get("")
def get_jobs(session: Session = Depends(get_session)):
    items = list_jobs(session)
    return {
        "code": 20000,
        "message": "ok",
        "data": [_job_to_dict(x) for x in items],
    }


@router.get("/audits")
def get_audits(session: Session = Depends(get_session)):
    items = list_audits(session)
    return {
        "code": 20000,
        "message": "ok",
        "data": [
            {
                "id": x.id,
                "operator": x.operator,
                "provider": x.provider,
                "action": x.action,
                "target_type": x.target_type,
                "target_id": x.target_id,
                "success": x.success,
                "detail": x.detail,
                "created_at": format_utc_iso(x.created_at),
            }
            for x in items
        ],
    }


@router.get("/{job_id}")
def get_job_by_id(job_id: int, session: Session = Depends(get_session)):
    item = get_job(session, job_id)
    if not item:
        raise HTTPException(status_code=404, detail="job not found")
    return {"code": 20000, "message": "ok", "data": _job_to_dict(item)}
