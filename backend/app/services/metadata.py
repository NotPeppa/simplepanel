import json
from typing import Any

from fastapi import HTTPException
from sqlmodel import Session

from app.core.config import settings
from app.services.accounts import get_account
from app.providers.aws.client import AwsProvider
from app.providers.do.client import DoProvider


def get_instance_options(
    session: Session,
    account_id: int,
    provider: str | None = None,
    resource_type: str | None = None,
    region: str | None = None,
) -> dict[str, Any]:
    account = get_account(session, account_id)
    if not account:
        raise HTTPException(status_code=404, detail="account not found")

    provider = provider or account.provider
    if provider != account.provider:
        raise HTTPException(status_code=400, detail="provider mismatch with account")

    if provider == "aws":
        aws_region = region or settings.aws_default_region
        client = AwsProvider(account.credentials_json, aws_region)
        regions = client.list_regions()
        resource_types = ["ec2", "lightsail"]

        if resource_type == "lightsail":
            images = client.list_lightsail_blueprints()
            sizes = client.list_lightsail_bundles()
            key_pairs = client.list_lightsail_key_pairs()
        else:
            images = client.list_ec2_images()
            sizes = client.list_ec2_instance_types()
            key_pairs = client.list_key_pairs()

        return {
            "provider": provider,
            "resource_types": resource_types,
            "regions": regions,
            "images": images,
            "sizes": sizes,
            "key_pairs": key_pairs,
        }

    if provider == "do":
        creds = json.loads(account.credentials_json or "{}")
        token = creds.get("token", "")
        if not token:
            raise HTTPException(status_code=400, detail="do token missing")
        client = DoProvider(token)
        return {
            "provider": provider,
            "resource_types": ["droplet"],
            "regions": client.list_regions(),
            "images": client.list_images(),
            "sizes": client.list_sizes(),
        }

    raise HTTPException(status_code=400, detail="unsupported provider")
