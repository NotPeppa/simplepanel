from datetime import datetime
import json

from fastapi import HTTPException
from sqlmodel import Session, select

from app.models.entities import AuditLog, CloudAccount, Instance, InstanceOptionsCache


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


def delete_account(session: Session, account_id: int) -> dict:
    account = get_account(session, account_id)
    if not account:
        raise HTTPException(status_code=404, detail="account not found")

    instances = list(session.exec(select(Instance).where(Instance.account_id == account_id)).all())
    removed_instances = len(instances)
    for inst in instances:
        session.delete(inst)
    for cached in session.exec(select(InstanceOptionsCache).where(InstanceOptionsCache.account_id == account_id)).all():
        session.delete(cached)

    detail = f"name={account.name} provider={account.provider} removed_instances={removed_instances}"
    session.add(
        AuditLog(
            operator="admin",
            provider=account.provider,
            action="delete_account",
            target_type="account",
            target_id=str(account.id),
            success=True,
            detail=detail,
            created_at=datetime.utcnow(),
        )
    )

    payload = {
        "id": account.id,
        "name": account.name,
        "provider": account.provider,
        "removed_instances": removed_instances,
    }
    session.delete(account)
    session.commit()
    return payload
