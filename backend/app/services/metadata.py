import json
from datetime import datetime
from typing import Any

from botocore.exceptions import BotoCoreError, ClientError
from fastapi import HTTPException
from sqlmodel import Session, select

from app.core.config import settings
from app.services.accounts import get_account
from app.models.entities import InstanceOptionsCache
from app.providers.aws.client import AwsProvider
from app.providers.do.client import DoProvider


# https://docs.aws.amazon.com/lightsail/latest/userguide/understanding-regions-and-availability-zones-in-amazon-lightsail.html
LIGHTSAIL_SUPPORTED_REGIONS = (
    "us-east-1", "us-east-2", "us-west-2",
    "ap-east-1", "ap-south-1", "ap-southeast-1", "ap-southeast-2",
    "ap-southeast-3", "ap-southeast-5", "ap-northeast-1", "ap-northeast-2",
    "ca-central-1", "eu-central-1", "eu-north-1", "eu-west-1",
    "eu-west-2", "eu-west-3", "eu-south-2", "sa-east-1",
)


def invalidate_instance_options_cache(
    session: Session, account_id: int, resource_type: str | None = None, region: str | None = None
) -> None:
    statement = select(InstanceOptionsCache).where(InstanceOptionsCache.account_id == account_id)
    if resource_type is not None:
        statement = statement.where(InstanceOptionsCache.resource_type == resource_type)
    if region is not None:
        statement = statement.where(InstanceOptionsCache.region == region)
    for cached in session.exec(statement).all():
        session.delete(cached)
    session.commit()


def get_instance_options(
    session: Session,
    account_id: int,
    provider: str | None = None,
    resource_type: str | None = None,
    region: str | None = None,
    regions_only: bool = False,
    refresh: bool = False,
) -> dict[str, Any]:
    account = get_account(session, account_id)
    if not account:
        raise HTTPException(status_code=404, detail="account not found")

    provider = provider or account.provider
    if provider != account.provider:
        raise HTTPException(status_code=400, detail="provider mismatch with account")

    cache_key = f"v3:{account_id}:{provider}:{resource_type or ''}:{region or ''}:{int(regions_only)}"
    cached = session.get(InstanceOptionsCache, cache_key)
    if cached and not refresh:
        return json.loads(cached.payload_json)

    def save_options(data: dict[str, Any]) -> dict[str, Any]:
        entry = cached or InstanceOptionsCache(
            cache_key=cache_key,
            account_id=account_id,
            resource_type=resource_type or "",
            region=region or "",
            payload_json="",
        )
        entry.payload_json = json.dumps(data, ensure_ascii=False)
        entry.updated_at = datetime.utcnow()
        session.add(entry)
        session.commit()
        return data

    if provider == "aws":
        aws_region = region or settings.aws_default_region
        resource_types = ["ec2", "lightsail"]
        try:
            if resource_type == "lightsail":
                if region and region not in LIGHTSAIL_SUPPORTED_REGIONS:
                    raise HTTPException(status_code=400, detail=f"{region} 不是 Lightsail 支持的区域，请选择列表中的区域")
                regions = [{"id": item, "name": item} for item in LIGHTSAIL_SUPPORTED_REGIONS]
                if region and not regions_only:
                    client = AwsProvider(account.credentials_json, region)
                    live_regions = client.list_lightsail_regions(include_availability_zones=True)
                    selected_region = next((item for item in live_regions if item["id"] == region), None)
                    if not selected_region:
                        raise HTTPException(status_code=400, detail=f"当前 AWS 账号无法使用 Lightsail 区域 {region}")
                    regions = [selected_region if item["id"] == region else item for item in regions]
            else:
                regions_client = AwsProvider(account.credentials_json, aws_region)
                client = regions_client
                regions = client.list_regions()
            availability_zones = []
            if resource_type == "lightsail" and not regions_only:
                availability_zones = next(
                    (item.get("availability_zones", []) for item in regions if item["id"] == region),
                    [],
                )
            if regions_only or not region:
                images, sizes, key_pairs = [], [], []
            elif resource_type == "lightsail":
                images = client.list_lightsail_blueprints()
                sizes = client.list_lightsail_bundles()
                key_pairs = client.list_lightsail_key_pairs()
            else:
                images = client.list_ec2_images()
                sizes = client.list_ec2_instance_types()
                key_pairs = client.list_key_pairs()
        except ClientError as exc:
            code = exc.response.get("Error", {}).get("Code", "")
            message = exc.response.get("Error", {}).get("Message", "")
            service = "lightsail" if resource_type == "lightsail" else "ec2"
            action = f"{service}:{exc.operation_name}"
            if code in {"AccessDenied", "AccessDeniedException", "UnauthorizedOperation"}:
                detail = f"AWS 在 {aws_region} 拒绝 {action}（{code}）：{message or '请检查当前凭证、IAM 和组织策略'}"
                raise HTTPException(status_code=403, detail=detail) from exc
            raise HTTPException(status_code=502, detail=f"AWS 获取实例选项失败：{message or code}") from exc
        except BotoCoreError as exc:
            raise HTTPException(
                status_code=502,
                detail=f"连接 AWS {aws_region} 失败，请检查网络或代理后重试：{exc}",
            ) from exc

        return save_options({
            "provider": provider,
            "resource_types": resource_types,
            "regions": regions,
            "availability_zones": availability_zones,
            "images": images,
            "sizes": sizes,
            "key_pairs": key_pairs,
        })

    if provider == "do":
        creds = json.loads(account.credentials_json or "{}")
        token = creds.get("token", "")
        if not token:
            raise HTTPException(status_code=400, detail="do token missing")
        client = DoProvider(token)
        return save_options({
            "provider": provider,
            "resource_types": ["droplet"],
            "regions": client.list_regions(),
            "images": client.list_images(),
            "sizes": client.list_sizes(),
        })

    raise HTTPException(status_code=400, detail="unsupported provider")
