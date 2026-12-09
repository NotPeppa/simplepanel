from datetime import datetime
import json
import logging

from botocore.exceptions import ClientError, SSLError
from fastapi import HTTPException
from sqlmodel import Session, select

from app.models.entities import Instance, AuditLog
from app.providers.aws.client import AwsProvider
from app.providers.do.client import DoProvider
from app.schemas.common import format_exception, format_utc_iso
from app.services.accounts import get_account
from app.services.metadata import LIGHTSAIL_SUPPORTED_REGIONS

logger = logging.getLogger(__name__)


def _normalize_regions(regions: list[str] | None) -> list[str]:
    if not regions:
        return []
    seen: set[str] = set()
    normalized: list[str] = []
    for raw in regions:
        code = str(raw or "").strip()
        if code and code not in seen:
            seen.add(code)
            normalized.append(code)
    return normalized


def _resolve_region(payload: dict, fallback: str = "") -> str:
    region = str(payload.get("region") or "").strip()
    if region:
        return region
    meta = payload.get("metadata") or {}
    if isinstance(meta, dict):
        location = meta.get("location") or {}
        if isinstance(location, dict) and location.get("regionName"):
            return str(location.get("regionName")).strip()
        placement = meta.get("Placement") or {}
        if isinstance(placement, dict) and placement.get("AvailabilityZone"):
            az = str(placement.get("AvailabilityZone") or "").strip()
            if az and az[-1].isalpha() and len(az) > 1 and az[-2].isdigit():
                return az[:-1]
    return str(fallback or "").strip()


def _upsert_instance(
    session: Session,
    payload: dict,
    provider: str,
    resource_type: str,
    account_id: int,
    region: str,
) -> tuple[Instance, str]:
    """Upsert by (provider, account_id, resource_type, external_id). No commit."""
    external_id = str(payload.get("external_id", "") or "")
    if not external_id:
        raise ValueError("external id missing")

    resolved_region = _resolve_region(payload, region)
    resolved_name = str(payload.get("name") or "").strip() or external_id

    existing = session.exec(
        select(Instance).where(
            Instance.provider == provider,
            Instance.account_id == account_id,
            Instance.resource_type == resource_type,
            Instance.external_id == external_id,
        )
    ).first()

    if existing:
        existing.name = resolved_name
        existing.region = resolved_region or existing.region
        existing.status = payload.get("status", existing.status)
        existing.public_ipv4 = payload.get("public_ipv4", existing.public_ipv4)
        existing.public_ipv6 = payload.get("public_ipv6", existing.public_ipv6)
        existing.ipv6_enabled = bool(payload.get("ipv6_enabled", existing.ipv6_enabled))
        existing.metadata_json = json.dumps(payload.get("metadata", {}), default=str, ensure_ascii=False)
        existing.updated_at = datetime.utcnow()
        session.add(existing)
        return existing, "updated"

    item = Instance(
        provider=provider,
        resource_type=resource_type,
        external_id=external_id,
        name=resolved_name,
        region=resolved_region,
        status=payload.get("status", "pending"),
        public_ipv4=payload.get("public_ipv4", ""),
        public_ipv6=payload.get("public_ipv6", ""),
        ipv6_enabled=bool(payload.get("ipv6_enabled", False)),
        account_id=account_id,
        metadata_json=json.dumps(payload.get("metadata", {}), default=str, ensure_ascii=False),
        created_at=datetime.utcnow(),
        updated_at=datetime.utcnow(),
    )
    session.add(item)
    return item, "created"


def _reconcile_region(
    session: Session,
    provider: str,
    account_id: int,
    resource_type: str,
    region: str | None,
    cloud_external_ids: set[str],
) -> int:
    """Delete local records not present in cloud for a successfully listed scope. No commit."""
    stmt = select(Instance).where(
        Instance.provider == provider,
        Instance.account_id == account_id,
        Instance.resource_type == resource_type,
    )
    if region is not None:
        stmt = stmt.where(Instance.region == region)

    local_items = list(session.exec(stmt).all())
    removed = 0
    for item in local_items:
        if not item.external_id:
            logger.warning(
                "skip reconcile empty external_id: id=%s provider=%s account=%s type=%s region=%s",
                item.id,
                provider,
                account_id,
                resource_type,
                item.region,
            )
            continue
        if item.external_id not in cloud_external_ids:
            detail = f"external_id={item.external_id} status={item.status} region={item.region}"
            session.add(
                AuditLog(
                    operator="sync",
                    provider=provider,
                    action="sync_remove",
                    target_type=resource_type,
                    target_id=item.external_id,
                    success=True,
                    detail=detail,
                    created_at=datetime.utcnow(),
                )
            )
            session.delete(item)
            removed += 1
    return removed


def _sync_aws_account(
    session: Session,
    account,
    account_id: int,
    resource_type: str = "all",
    regions: list[str] | None = None,
) -> dict:
    selected_regions = _normalize_regions(regions)

    if selected_regions:
        if resource_type == "lightsail":
            unsupported = [r for r in selected_regions if r not in LIGHTSAIL_SUPPORTED_REGIONS]
            if unsupported:
                return {
                    "account_id": account_id,
                    "requested_regions": selected_regions,
                    "synced": 0,
                    "created": 0,
                    "updated": 0,
                    "removed": 0,
                    "regions_ok": [],
                    "errors": [{"region": r, "error": f"{r} 不是 Lightsail 支持的区域"} for r in unsupported],
                    "enum_failed": True,
                }
        ec2_regions = list(selected_regions) if resource_type in {"all", "ec2"} else []
        lightsail_regions = (
            [r for r in selected_regions if r in LIGHTSAIL_SUPPORTED_REGIONS]
            if resource_type in {"all", "lightsail"}
            else []
        )
        all_regions = list(selected_regions)
    else:
        bootstrap_region = json.loads(account.credentials_json or "{}").get("region") or "us-east-1"
        client = AwsProvider(account.credentials_json, bootstrap_region)

        try:
            ec2_region_items = client.list_regions() if resource_type in {"all", "ec2"} else []
            lightsail_region_items = client.list_lightsail_regions() if resource_type in {"all", "lightsail"} else []
        except Exception as exc:
            return {
                "account_id": account_id,
                "requested_regions": [],
                "synced": 0,
                "created": 0,
                "updated": 0,
                "removed": 0,
                "regions_ok": [],
                "errors": [{"region": "*", "error": format_exception(exc)}],
                "enum_failed": True,
            }

        ec2_regions = [str(x.get("id")) for x in ec2_region_items if x.get("id")]
        lightsail_regions = [str(x.get("id")) for x in lightsail_region_items if x.get("id")]

        if resource_type == "lightsail" and not lightsail_regions:
            return {
                "account_id": account_id,
                "requested_regions": [],
                "synced": 0,
                "created": 0,
                "updated": 0,
                "removed": 0,
                "regions_ok": [],
                "errors": [{"region": "*", "error": "无法获取 Lightsail 区域，请检查 lightsail:GetRegions 权限"}],
                "enum_failed": True,
            }

        if resource_type == "all" and not lightsail_regions:
            lightsail_regions = [
                str(r["id"])
                for r in ec2_region_items
                if r.get("id") and r.get("status") == "opt-in-not-required"
            ]
            logger.info(
                "lightsail regions empty, fallback to ec2 opt-in-not-required regions=%s",
                ",".join(lightsail_regions) or "-",
            )

        all_regions = sorted(set(ec2_regions + lightsail_regions))

    logger.info(
        "aws sync regions account %s selected=%s ec2=%s lightsail=%s",
        account_id,
        ",".join(selected_regions) or "ALL",
        ",".join(ec2_regions) or "-",
        ",".join(lightsail_regions) or "-",
    )

    created = updated = removed = synced = 0
    regions_ok: list[str] = []
    errors: list[dict] = []

    for region in all_regions:
        regional_client = AwsProvider(account.credentials_json, region)
        region_ok = False

        if region in ec2_regions:
            try:
                ec2_items = regional_client.list_ec2_instances()
                cloud_ids: set[str] = set()
                for payload in ec2_items:
                    ext = str(payload.get("external_id", "") or "")
                    if not ext:
                        continue
                    cloud_ids.add(ext)
                    item_region = str(payload.get("region") or region)
                    try:
                        _, action = _upsert_instance(session, payload, "aws", "ec2", account_id, item_region)
                        if action == "created":
                            created += 1
                        else:
                            updated += 1
                        synced += 1
                    except ValueError:
                        continue
                removed += _reconcile_region(session, "aws", account_id, "ec2", region, cloud_ids)
                session.commit()
                region_ok = True
            except (ClientError, SSLError, Exception) as exc:
                session.rollback()
                errors.append({"region": region, "error": f"ec2: {format_exception(exc)}"})
                logger.warning("aws ec2 sync failed account=%s region=%s error=%s", account_id, region, format_exception(exc))

        if region in lightsail_regions:
            try:
                lightsail_items = regional_client.list_lightsail_instances()
                cloud_ids = set()
                for payload in lightsail_items:
                    ext = str(payload.get("external_id", "") or "")
                    if not ext:
                        continue
                    cloud_ids.add(ext)
                    item_region = str(payload.get("region") or region)
                    try:
                        _, action = _upsert_instance(session, payload, "aws", "lightsail", account_id, item_region)
                        if action == "created":
                            created += 1
                        else:
                            updated += 1
                        synced += 1
                    except ValueError:
                        continue
                removed += _reconcile_region(session, "aws", account_id, "lightsail", region, cloud_ids)
                session.commit()
                region_ok = True
            except (ClientError, SSLError, Exception) as exc:
                session.rollback()
                errors.append({"region": region, "error": f"lightsail: {format_exception(exc)}"})
                logger.warning(
                    "aws lightsail sync failed account=%s region=%s error=%s",
                    account_id,
                    region,
                    format_exception(exc),
                )

        if region_ok:
            regions_ok.append(region)

    return {
        "account_id": account_id,
        "requested_regions": selected_regions,
        "synced": synced,
        "created": created,
        "updated": updated,
        "removed": removed,
        "regions_ok": regions_ok,
        "errors": errors,
        "enum_failed": False,
    }


def _sync_do_account(session: Session, account, account_id: int) -> dict:
    token = json.loads(account.credentials_json or "{}").get("token", "")
    client = DoProvider(token)
    created = updated = removed = synced = 0
    errors: list[dict] = []

    try:
        droplet_items = client.list_droplets()
    except Exception as exc:
        return {
            "account_id": account_id,
            "synced": 0,
            "created": 0,
            "updated": 0,
            "removed": 0,
            "regions_ok": [],
            "errors": [{"region": "*", "error": format_exception(exc)}],
            "enum_failed": True,
        }

    try:
        cloud_ids: set[str] = set()
        for payload in droplet_items:
            region = str(payload.get("region") or _resolve_region(payload, ""))
            ext = str(payload.get("external_id", "") or "")
            if not ext:
                continue
            cloud_ids.add(ext)
            try:
                _, action = _upsert_instance(session, payload, "do", "droplet", account_id, region)
                if action == "created":
                    created += 1
                else:
                    updated += 1
                synced += 1
            except ValueError:
                continue
        removed += _reconcile_region(session, "do", account_id, "droplet", None, cloud_ids)
        session.commit()
    except Exception as exc:
        session.rollback()
        errors.append({"region": "*", "error": format_exception(exc)})
        return {
            "account_id": account_id,
            "synced": synced,
            "created": created,
            "updated": updated,
            "removed": removed,
            "regions_ok": [],
            "errors": errors,
            "enum_failed": True,
        }

    return {
        "account_id": account_id,
        "synced": synced,
        "created": created,
        "updated": updated,
        "removed": removed,
        "regions_ok": ["*"],
        "errors": errors,
        "enum_failed": False,
    }


def sync_account_instances(
    session: Session,
    account_id: int,
    resource_type: str = "all",
    regions: list[str] | None = None,
) -> dict:
    """Sync one account. Returns stats dict with enum_failed flag for job status."""
    account = get_account(session, account_id)
    if not account:
        raise HTTPException(status_code=404, detail="account not found")

    selected_regions = _normalize_regions(regions)

    if account.provider == "aws":
        if resource_type not in {"all", "ec2", "lightsail"}:
            raise HTTPException(status_code=400, detail="unsupported aws sync resource type")
        return _sync_aws_account(session, account, account_id, resource_type, regions=selected_regions)
    if account.provider == "do":
        if resource_type != "all":
            raise HTTPException(status_code=400, detail="resource type not available for do")
        if selected_regions:
            raise HTTPException(status_code=400, detail="regions filter not available for do")
        return _sync_do_account(session, account, account_id)
    raise HTTPException(status_code=400, detail="unsupported provider")


def _fetch_single_cloud_payload(account, inst: Instance) -> dict | None:
    if account.provider == "aws":
        client = AwsProvider(account.credentials_json, inst.region or "us-east-1")
        if inst.resource_type == "ec2":
            details = client.describe_ec2_instances([inst.external_id])
            return details.get(inst.external_id)
        if inst.resource_type == "lightsail":
            return client.get_lightsail_instance(inst.external_id)
        raise HTTPException(status_code=400, detail="unsupported aws resource type")
    if account.provider == "do":
        token = json.loads(account.credentials_json or "{}").get("token", "")
        client = DoProvider(token)
        if inst.resource_type == "droplet":
            return client.get_droplet(inst.external_id)
        raise HTTPException(status_code=400, detail="unsupported do resource type")
    raise HTTPException(status_code=400, detail="unsupported provider")


def refresh_instance(session: Session, instance_id: int) -> dict:
    """Refresh one local instance from cloud. Removes local record if cloud resource is gone."""
    inst = session.get(Instance, instance_id)
    if not inst:
        raise HTTPException(status_code=404, detail="instance not found")
    if not inst.external_id:
        raise HTTPException(status_code=400, detail="instance external_id missing")

    account = get_account(session, inst.account_id)
    if not account:
        raise HTTPException(status_code=404, detail="account not found")

    try:
        payload = _fetch_single_cloud_payload(account, inst)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"cloud refresh failed: {format_exception(exc)}") from exc

    if not payload:
        detail = f"external_id={inst.external_id} status={inst.status} region={inst.region}"
        session.add(
            AuditLog(
                operator="admin",
                provider=inst.provider,
                action="sync_remove",
                target_type=inst.resource_type,
                target_id=inst.external_id,
                success=True,
                detail=f"single refresh not found on cloud; {detail}",
                created_at=datetime.utcnow(),
            )
        )
        removed = {
            "id": inst.id,
            "provider": inst.provider,
            "resource_type": inst.resource_type,
            "external_id": inst.external_id,
            "name": inst.name,
            "region": inst.region,
            "status": inst.status,
            "account_id": inst.account_id,
        }
        session.delete(inst)
        session.commit()
        return {"action": "removed", "instance": removed}

    _, action = _upsert_instance(
        session,
        payload,
        inst.provider,
        inst.resource_type,
        inst.account_id,
        inst.region or "",
    )
    session.commit()
    session.refresh(inst)
    return {
        "action": action,
        "instance": {
            "id": inst.id,
            "provider": inst.provider,
            "resource_type": inst.resource_type,
            "external_id": inst.external_id,
            "name": inst.name,
            "region": inst.region,
            "status": inst.status,
            "public_ipv4": inst.public_ipv4,
            "public_ipv6": inst.public_ipv6,
            "ipv6_enabled": inst.ipv6_enabled,
            "account_id": inst.account_id,
            "metadata": json.loads(inst.metadata_json or "{}"),
            "updated_at": format_utc_iso(inst.updated_at),
        },
    }
