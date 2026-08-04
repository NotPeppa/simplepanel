from datetime import datetime
import json

from sqlmodel import Session, col, select

from app.models.entities import OperationJob, AuditLog


def create_job(
    session: Session,
    provider: str,
    action: str,
    target_type: str,
    target_id: str,
    request_payload: dict,
) -> OperationJob:
    job = OperationJob(
        provider=provider,
        action=action,
        target_type=target_type,
        target_id=target_id,
        status="pending",
        request_payload=json.dumps(request_payload, ensure_ascii=False),
        created_at=datetime.utcnow(),
        updated_at=datetime.utcnow(),
    )
    session.add(job)
    session.commit()
    session.refresh(job)
    return job


def update_job(
    session: Session,
    job_id: int,
    status: str,
    result_payload: dict | None = None,
    error_message: str = "",
) -> OperationJob | None:
    job = session.get(OperationJob, job_id)
    if not job:
        return None
    job.status = status
    job.result_payload = json.dumps(result_payload or {}, ensure_ascii=False)
    job.error_message = error_message
    job.updated_at = datetime.utcnow()
    session.add(job)
    session.commit()
    session.refresh(job)
    return job


def list_jobs(session: Session) -> list[OperationJob]:
    return list(session.exec(select(OperationJob).order_by(OperationJob.id.desc())).all())


def get_job(session: Session, job_id: int) -> OperationJob | None:
    return session.get(OperationJob, job_id)


def find_active_sync_job(session: Session, account_id: int) -> OperationJob | None:
    return session.exec(
        select(OperationJob)
        .where(
            OperationJob.action == "sync",
            OperationJob.target_type == "account",
            OperationJob.target_id == str(account_id),
            col(OperationJob.status).in_(["pending", "running"]),
        )
        .order_by(col(OperationJob.id).desc())
    ).first()


def add_audit_log(
    session: Session,
    operator: str,
    provider: str,
    action: str,
    target_type: str,
    target_id: str,
    success: bool,
    detail: str,
) -> AuditLog:
    log = AuditLog(
        operator=operator,
        provider=provider,
        action=action,
        target_type=target_type,
        target_id=target_id,
        success=success,
        detail=detail,
        created_at=datetime.utcnow(),
    )
    session.add(log)
    session.commit()
    session.refresh(log)
    return log


def list_audits(session: Session) -> list[AuditLog]:
    return list(session.exec(select(AuditLog).order_by(AuditLog.id.desc())).all())
