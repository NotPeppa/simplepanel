from fastapi import APIRouter, Depends
from sqlmodel import Session

from app.core.database import get_session
from app.core.security import require_api_key
from app.services.jobs import list_jobs, list_audits

router = APIRouter(prefix="/api/v1/jobs", tags=["jobs"], dependencies=[Depends(require_api_key)])


@router.get("")
def get_jobs(session: Session = Depends(get_session)):
    items = list_jobs(session)
    return {
        "code": 20000,
        "message": "ok",
        "data": [
            {
                "id": x.id,
                "provider": x.provider,
                "action": x.action,
                "target_type": x.target_type,
                "target_id": x.target_id,
                "status": x.status,
                "result_payload": x.result_payload,
                "error_message": x.error_message,
            }
            for x in items
        ],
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
                "created_at": x.created_at,
            }
            for x in items
        ],
    }
