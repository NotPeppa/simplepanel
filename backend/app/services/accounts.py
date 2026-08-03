from datetime import datetime
import json

from sqlmodel import Session, select

from app.models.entities import CloudAccount


def create_account(session: Session, name: str, provider: str, credentials: dict) -> CloudAccount:
    account = CloudAccount(
        name=name,
        provider=provider,
        credentials_json=json.dumps(credentials, ensure_ascii=False),
        created_at=datetime.utcnow(),
        updated_at=datetime.utcnow(),
    )
    session.add(account)
    session.commit()
    session.refresh(account)
    return account


def list_accounts(session: Session) -> list[CloudAccount]:
    return list(session.exec(select(CloudAccount).order_by(CloudAccount.id.desc())).all())


def get_account(session: Session, account_id: int) -> CloudAccount | None:
    return session.get(CloudAccount, account_id)
