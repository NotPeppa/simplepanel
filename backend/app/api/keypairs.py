from fastapi import APIRouter, Depends
from sqlmodel import Session

from app.core.database import get_session
from app.core.security import require_api_key
from app.schemas.keypairs import KeyPairCreateRequest
from app.services.keypairs import create_key_pair

router = APIRouter(prefix="/api/v1/keypairs", tags=["keypairs"], dependencies=[Depends(require_api_key)])


@router.post("/aws")
def post_create_aws_keypair(payload: KeyPairCreateRequest, session: Session = Depends(get_session)):
    data = create_key_pair(session=session, account_id=payload.account_id, region=payload.region, name=payload.name)
    return {"code": 20000, "message": "created", "data": data}
