from fastapi import APIRouter, Depends
from sqlmodel import Session

from app.core.database import get_session
from app.core.security import require_api_key
from app.services.metadata import get_instance_options

router = APIRouter(prefix="/api/v1/metadata", tags=["metadata"], dependencies=[Depends(require_api_key)])


@router.get("/instance-options")
def get_instance_options_endpoint(
    account_id: int,
    provider: str | None = None,
    resource_type: str | None = None,
    region: str | None = None,
    regions_only: bool = False,
    refresh: bool = False,
    session: Session = Depends(get_session),
):
    data = get_instance_options(
        session=session,
        account_id=account_id,
        provider=provider,
        resource_type=resource_type,
        region=region,
        regions_only=regions_only,
        refresh=refresh,
    )
    return {"code": 20000, "message": "ok", "data": data}
