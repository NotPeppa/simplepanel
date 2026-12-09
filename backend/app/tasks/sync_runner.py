import logging
import threading

from sqlmodel import Session, col, select

from app.core.database import engine
from app.models.entities import OperationJob
from app.schemas.common import format_exception
from app.services.jobs import update_job
from app.services.sync import sync_account_instances

logger = logging.getLogger(__name__)

_sync_lock = threading.Lock()
_running_accounts: set[int] = set()


def _try_acquire_account(account_id: int) -> bool:
    with _sync_lock:
        if account_id in _running_accounts:
            return False
        _running_accounts.add(account_id)
        return True


def _release_account(account_id: int) -> None:
    with _sync_lock:
        _running_accounts.discard(account_id)


def run_sync_job(
    account_id: int,
    job_id: int,
    resource_type: str = "all",
    regions: list[str] | None = None,
) -> None:
    if not _try_acquire_account(account_id):
        with Session(engine) as session:
            update_job(
                session,
                job_id,
                "failed",
                {"account_id": account_id},
                "another sync is already running for this account",
            )
        return

    try:
        with Session(engine) as session:
            update_job(session, job_id, "running")
            try:
                result = sync_account_instances(session, account_id, resource_type, regions=regions)
            except Exception as exc:
                logger.exception("run_sync_job failed account=%s job=%s", account_id, job_id)
                update_job(session, job_id, "failed", {"account_id": account_id}, format_exception(exc))
                return

            payload = {
                "account_id": result.get("account_id", account_id),
                "resource_type": resource_type,
                "requested_regions": result.get("requested_regions", regions or []),
                "synced": result.get("synced", 0),
                "created": result.get("created", 0),
                "updated": result.get("updated", 0),
                "removed": result.get("removed", 0),
                "regions_ok": result.get("regions_ok", []),
                "errors": result.get("errors", []),
            }
            enum_failed = result.get("enum_failed", False)
            errors = result.get("errors") or []
            regions_ok = result.get("regions_ok") or []

            if enum_failed or (errors and not regions_ok):
                status = "failed"
                error_message = errors[0].get("error", "sync failed") if errors else "sync failed"
            else:
                status = "success"
                error_message = ""

            update_job(session, job_id, status, payload, error_message)
    finally:
        _release_account(account_id)


def fail_interrupted_sync_jobs() -> int:
    """Mark leftover pending/running sync jobs as failed after process restart."""
    with Session(engine) as session:
        jobs = list(
            session.exec(
                select(OperationJob).where(
                    OperationJob.action == "sync",
                    col(OperationJob.status).in_(["pending", "running"]),
                )
            ).all()
        )
        for job in jobs:
            update_job(
                session,
                job.id,
                "failed",
                {"account_id": int(job.target_id) if str(job.target_id).isdigit() else job.target_id},
                "interrupted by restart",
            )
        if jobs:
            logger.info("marked %s interrupted sync job(s) as failed", len(jobs))
        return len(jobs)
