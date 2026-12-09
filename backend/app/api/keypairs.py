from fastapi import APIRouter, Depends
from sqlmodel import Session

from app.core.database import get_session
from app.core.security import require_api_key
from app.schemas.keypairs import KeyPairCreateRequest, KeyPairImportRequest
from app.services.keypairs import create_key_pair, import_key_pair

router = APIRouter(prefix="/api/v1/keypairs", tags=["keypairs"], dependencies=[Depends(require_api_key)])


@router.post("/aws")
def post_create_aws_keypair(payload: KeyPairCreateRequest, session: Session = Depends(get_session)):
    data = create_key_pair(
        session=session,
        account_id=payload.account_id,
        region=payload.region,
        name=payload.name,
        resource_type=payload.resource_type,
    )
    return {"code": 20000, "message": "created", "data": data}


@router.post("/aws/import")
def post_import_aws_keypair(payload: KeyPairImportRequest, session: Session = Depends(get_session)):
    data = import_key_pair(
        session=session,
        account_id=payload.account_id,
        region=payload.region,
        name=payload.name,
        resource_type=payload.resource_type,
        key_material=payload.key_material,
    )
    return {"code": 20000, "message": "imported", "data": data}
