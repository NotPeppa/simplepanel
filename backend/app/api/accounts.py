from fastapi import APIRouter, Depends
from sqlmodel import Session

from app.core.database import get_session
from app.core.security import require_api_key
from app.schemas.accounts import AccountCreate
from app.services.accounts import create_account, delete_account, list_accounts

router = APIRouter(prefix="/api/v1/accounts", tags=["accounts"], dependencies=[Depends(require_api_key)])


@router.get("")
def get_accounts(session: Session = Depends(get_session)):
    items = list_accounts(session)
    return {
        "code": 20000,
        "message": "ok",
        "data": [
            {"id": x.id, "name": x.name, "provider": x.provider}
            for x in items
        ],
    }


@router.post("")
def post_account(payload: AccountCreate, session: Session = Depends(get_session)):
    acc = create_account(session, payload.name, payload.provider, payload.credentials)
    return {
        "code": 20000,
        "message": "created",
        "data": {"id": acc.id, "name": acc.name, "provider": acc.provider},
    }


@router.delete("/{account_id}")
def remove_account(account_id: int, session: Session = Depends(get_session)):
    data = delete_account(session, account_id)
    return {"code": 20000, "message": "deleted", "data": data}
