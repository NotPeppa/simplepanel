import json

from fastapi import HTTPException
from sqlmodel import Session

from app.providers.aws.client import AwsProvider
from app.services.accounts import get_account


def create_key_pair(session: Session, account_id: int, region: str, name: str) -> dict[str, str]:
    account = get_account(session, account_id)
    if not account:
        raise HTTPException(status_code=404, detail="account not found")
    if account.provider != "aws":
        raise HTTPException(status_code=400, detail="provider must be aws")

    creds = json.loads(account.credentials_json or "{}")
    if not creds.get("access_key_id") or not creds.get("secret_access_key"):
        raise HTTPException(status_code=400, detail="aws credentials missing")

    client = AwsProvider(account.credentials_json, region)
    return client.create_key_pair(name)
