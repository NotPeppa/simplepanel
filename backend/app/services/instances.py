from datetime import datetime
import json
import logging
from botocore.exceptions import ClientError, SSLError

from fastapi import HTTPException
from sqlmodel import Session, select

from app.models.entities import Instance
from app.providers.aws.client import AwsProvider
from app.providers.do.client import DoProvider
from app.services.accounts import get_account, list_accounts
from app.schemas.common import format_exception


def list_instances(session: Session, provider: str | None = None, account_id: int | None = None) -> list[Instance]:
    stmt = select(Instance).order_by(Instance.id.desc())
    if provider:
        stmt = stmt.where(Instance.provider == provider)
    if account_id:
        stmt = stmt.where(Instance.account_id == account_id)
    items = list(session.exec(stmt).all())

    aws_instances = [x for x in items if x.provider == "aws" and x.resource_type == "ec2" and x.external_id]
    if aws_instances:
        account_ids = {x.account_id for x in aws_instances}
        for account_id in account_ids:
            account = get_account(session, account_id)
            if not account:
                continue
            region_map: dict[str, list[Instance]] = {}
            for inst in aws_instances:
                if inst.account_id != account_id:
                    continue
                region_map.setdefault(inst.region, []).append(inst)
            for region, region_instances in region_map.items():
                client = AwsProvider(account.credentials_json, region)
                try:
                    details = client.describe_ec2_instances([x.external_id for x in region_instances])
                except (ClientError, SSLError) as exc:
                    logging.warning(
                        "aws instance refresh failed: account=%s region=%s error=%s",
                        account_id,
                        region,
                        format_exception(exc),
                    )
                    continue
                type_specs = client.get_ec2_instance_type_specs(
                    list({info.get("metadata", {}).get("InstanceType") for info in details.values() if info.get("metadata")})
                )
                for inst in region_instances:
                    info = details.get(inst.external_id)
                    if not info:
                        continue
                    if info.get("status"):
                        inst.status = info["status"]
                    if info.get("public_ipv4") is not None:
                        inst.public_ipv4 = info.get("public_ipv4", "")
                    if info.get("public_ipv6") is not None:
                        inst.public_ipv6 = info.get("public_ipv6", "")
                    if info.get("metadata") and info["metadata"].get("InstanceType") in type_specs:
                        info["metadata"]["spec"] = type_specs[info["metadata"]["InstanceType"]]
                    inst.metadata_json = json.dumps(info.get("metadata", {}), default=str, ensure_ascii=False)
                    inst.updated_at = datetime.utcnow()
                    session.add(inst)
        session.commit()
        for inst in aws_instances:
            session.refresh(inst)

    return items


def get_instance(session: Session, instance_id: int) -> Instance:
    item = session.get(Instance, instance_id)
    if not item:
        raise HTTPException(status_code=404, detail="instance not found")
    return item


def remove_terminated_ec2_record(session: Session, instance_id: int) -> Instance:
    item = get_instance(session, instance_id)
    if item.provider != "aws" or item.resource_type != "ec2":
        raise HTTPException(status_code=400, detail="only AWS EC2 records can be removed")
    if item.status != "terminated":
        raise HTTPException(status_code=409, detail="only terminated EC2 records can be removed")

    session.delete(item)
    session.commit()
    return item


def create_instances(
    session: Session,
    provider: str,
    resource_type: str,
    account_id: int,
    region: str,
    name: str,
    image: str,
    size: str,
    count: int,
    extra: dict,
) -> list[Instance]:
    account = get_account(session, account_id)
    if not account:
        raise HTTPException(status_code=404, detail="account not found")
    if account.provider != provider:
        raise HTTPException(status_code=400, detail="provider mismatch")

    created_payloads: list[dict]

    if provider == "aws":
        client = AwsProvider(account.credentials_json, region)
        if resource_type == "ec2":
            created_payloads = client.create_ec2(name, image, size, count=count, extra=extra)
        elif resource_type == "lightsail":
            created_payloads = [client.create_lightsail(name, image, size, extra=extra)]
        else:
            raise HTTPException(status_code=400, detail="invalid aws resource type")
    elif provider == "do":
        token = json.loads(account.credentials_json).get("token", "")
        client = DoProvider(token)
        created_payloads = client.create_droplet(
            name=name,
            image=image,
            size=size,
            region=region,
            count=count,
            ipv6=bool(extra.get("ipv6", True)),
        )
    else:
        raise HTTPException(status_code=400, detail="unsupported provider")

    result: list[Instance] = []
    for payload in created_payloads:
        item = Instance(
            provider=provider,
            resource_type=resource_type,
            external_id=str(payload.get("external_id", "")),
            name=payload.get("name", name),
            region=region,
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
        session.commit()
        session.refresh(item)
        result.append(item)
    return result


def _upsert_instance(session: Session, payload: dict, provider: str, resource_type: str, account_id: int, region: str) -> Instance:
    external_id = str(payload.get("external_id", ""))
    existing = session.exec(
        select(Instance).where(Instance.provider == provider, Instance.external_id == external_id)
    ).first()
    if existing:
        existing.name = payload.get("name", existing.name)
        existing.region = region or existing.region
        existing.status = payload.get("status", existing.status)
        existing.public_ipv4 = payload.get("public_ipv4", existing.public_ipv4)
        existing.public_ipv6 = payload.get("public_ipv6", existing.public_ipv6)
        existing.ipv6_enabled = bool(payload.get("ipv6_enabled", existing.ipv6_enabled))
        existing.metadata_json = json.dumps(payload.get("metadata", {}), default=str, ensure_ascii=False)
        existing.updated_at = datetime.utcnow()
        session.add(existing)
        session.commit()
        session.refresh(existing)
        return existing

    if not external_id:
        raise HTTPException(status_code=400, detail="external id missing")

    item = Instance(
        provider=provider,
        resource_type=resource_type,
        external_id=external_id,
        name=payload.get("name", ""),
        region=region,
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
    session.commit()
    session.refresh(item)
    return item


def sync_account_instances(session: Session, account_id: int) -> list[Instance]:
    account = get_account(session, account_id)
    if not account:
        raise HTTPException(status_code=404, detail="account not found")

    synced: list[Instance] = []
    if account.provider == "aws":
        bootstrap_region = json.loads(account.credentials_json or "{}").get("region") or "us-east-1"
        client = AwsProvider(account.credentials_json, bootstrap_region)
        ec2_region_items = client.list_regions()
        ec2_regions = [x.get("id") for x in ec2_region_items if x.get("id")]
        lightsail_region_items = client.list_lightsail_regions()
        lightsail_regions = [x.get("id") for x in lightsail_region_items if x.get("id")]
        logging.warning(
            "aws sync regions account %s ec2=%s lightsail=%s",
            account_id,
            ",".join(ec2_regions) or "-",
            ",".join(lightsail_regions) or "-",
        )
        for region in sorted(set(ec2_regions + lightsail_regions)):
            regional_client = AwsProvider(account.credentials_json, region)
            if region in ec2_regions:
                ec2_items = regional_client.list_ec2_instances()
                for payload in ec2_items:
                    synced.append(_upsert_instance(session, payload, "aws", "ec2", account_id, region))
            if region in lightsail_regions:
                lightsail_items = regional_client.list_lightsail_instances()
                if not lightsail_items:
                    logging.warning("lightsail list empty or failed for account %s region %s", account_id, region)
                    continue
                for payload in lightsail_items:
                    synced.append(_upsert_instance(session, payload, "aws", "lightsail", account_id, region))

        if not lightsail_regions:
            ec2_candidate = [r for r in ec2_region_items if r.get("id") and r.get("status") == "opt-in-not-required"]
            fallback_regions = [r["id"] for r in ec2_candidate]
            logging.warning(
                "lightsail regions empty, fallback to ec2 opt-in-not-required regions=%s",
                ",".join(fallback_regions) or "-",
            )
            for region in fallback_regions:
                regional_client = AwsProvider(account.credentials_json, region)
                lightsail_items = regional_client.list_lightsail_instances()
                if not lightsail_items:
                    logging.warning("lightsail list empty or failed for account %s region %s", account_id, region)
                    continue
                for payload in lightsail_items:
                    synced.append(_upsert_instance(session, payload, "aws", "lightsail", account_id, region))
    elif account.provider == "do":
        token = json.loads(account.credentials_json or "{}").get("token", "")
        client = DoProvider(token)
        droplet_items = client.list_droplets()
        for payload in droplet_items:
            region = payload.get("region", "")
            synced.append(_upsert_instance(session, payload, "do", "droplet", account_id, region))
    else:
        raise HTTPException(status_code=400, detail="unsupported provider")

    return synced


def sync_all_instances(session: Session) -> dict[int, list[Instance]]:
    result: dict[int, list[Instance]] = {}
    for account in list_accounts(session):
        result[account.id] = sync_account_instances(session, account.id)
    return result


def apply_action(session: Session, instance_id: int, action: str) -> dict:
    inst = get_instance(session, instance_id)
    account = get_account(session, inst.account_id)
    if not account:
        raise HTTPException(status_code=404, detail="account not found")

    if inst.provider == "aws":
        client = AwsProvider(account.credentials_json, inst.region)
        if inst.resource_type == "ec2":
            if action == "start":
                result = client.start_ec2(inst.external_id)
                inst.status = "pending"
            elif action == "stop":
                result = client.stop_ec2(inst.external_id)
                inst.status = "stopping"
            elif action == "terminate":
                result = client.terminate_ec2(inst.external_id)
                inst.status = "terminated"
            else:
                raise HTTPException(status_code=400, detail="unsupported action for ec2")
        elif inst.resource_type == "lightsail":
            if action == "start":
                result = client.start_lightsail(inst.external_id)
                inst.status = "starting"
            elif action == "stop":
                result = client.stop_lightsail(inst.external_id)
                inst.status = "stopping"
            elif action == "terminate":
                result = client.terminate_lightsail(inst.external_id)
                inst.status = "terminated"
            else:
                raise HTTPException(status_code=400, detail="unsupported action for lightsail")
        else:
            raise HTTPException(status_code=400, detail="invalid aws resource")
    elif inst.provider == "do":
        token = json.loads(account.credentials_json).get("token", "")
        client = DoProvider(token)
        if action == "start":
            result = client.start_droplet(inst.external_id)
            inst.status = "active"
        elif action == "stop":
            result = client.stop_droplet(inst.external_id)
            inst.status = "off"
        elif action == "terminate":
            result = client.terminate_droplet(inst.external_id)
            inst.status = "terminated"
        elif action == "enable_ipv6":
            result = client.enable_ipv6(inst.external_id)
            inst.ipv6_enabled = True
        else:
            raise HTTPException(status_code=400, detail="unsupported action for droplet")
    else:
        raise HTTPException(status_code=400, detail="unsupported provider")

    inst.updated_at = datetime.utcnow()
    session.add(inst)
    session.commit()
    session.refresh(inst)
    return result


def list_aws_ec2_instances_brief(
    session: Session,
    account_id: int,
    region: str,
) -> list[dict]:
    account = get_account(session, account_id)
    if not account or account.provider != "aws":
        raise HTTPException(status_code=404, detail="aws account not found")
    client = AwsProvider(account.credentials_json, region)
    try:
        return client.list_ec2_instances_brief()
    except ClientError as exc:
        raise HTTPException(status_code=400, detail=format_exception(exc))


def get_aws_security_group(
    session: Session,
    account_id: int,
    region: str,
    group_id: str,
) -> dict:
    account = get_account(session, account_id)
    if not account or account.provider != "aws":
        raise HTTPException(status_code=404, detail="aws account not found")
    client = AwsProvider(account.credentials_json, region)
    try:
        return client.get_security_group(group_id)
    except ClientError as exc:
        raise HTTPException(status_code=400, detail=format_exception(exc))


def list_aws_lightsail_instances_brief(
    session: Session,
    account_id: int,
    region: str,
) -> list[dict]:
    account = get_account(session, account_id)
    if not account or account.provider != "aws":
        raise HTTPException(status_code=404, detail="aws account not found")
    client = AwsProvider(account.credentials_json, region)
    try:
        return client.list_lightsail_instances_brief()
    except ClientError as exc:
        raise HTTPException(status_code=400, detail=format_exception(exc))


def get_aws_lightsail_firewall(
    session: Session,
    account_id: int,
    region: str,
    instance_name: str,
) -> dict:
    account = get_account(session, account_id)
    if not account or account.provider != "aws":
        raise HTTPException(status_code=404, detail="aws account not found")
    client = AwsProvider(account.credentials_json, region)
    try:
        return client.get_lightsail_firewall(instance_name)
    except ClientError as exc:
        raise HTTPException(status_code=400, detail=format_exception(exc))


def add_aws_lightsail_firewall_rule(
    session: Session,
    account_id: int,
    region: str,
    instance_name: str,
    protocol: str,
    from_port: int | None = None,
    to_port: int | None = None,
    cidr: str | None = None,
) -> dict:
    account = get_account(session, account_id)
    if not account or account.provider != "aws":
        raise HTTPException(status_code=404, detail="aws account not found")
    client = AwsProvider(account.credentials_json, region)
    try:
        return client.add_lightsail_firewall_rule(instance_name, protocol, from_port, to_port, cidr)
    except ClientError as exc:
        raise HTTPException(status_code=400, detail=format_exception(exc))


def remove_aws_lightsail_firewall_rule(
    session: Session,
    account_id: int,
    region: str,
    instance_name: str,
    protocol: str,
    from_port: int | None = None,
    to_port: int | None = None,
    cidr: str | None = None,
) -> dict:
    account = get_account(session, account_id)
    if not account or account.provider != "aws":
        raise HTTPException(status_code=404, detail="aws account not found")
    client = AwsProvider(account.credentials_json, region)
    try:
        return client.remove_lightsail_firewall_rule(instance_name, protocol, from_port, to_port, cidr)
    except ClientError as exc:
        raise HTTPException(status_code=400, detail=format_exception(exc))


def add_aws_security_group_rule(
    session: Session,
    account_id: int,
    region: str,
    group_id: str,
    protocol: str,
    from_port: int | None = None,
    to_port: int | None = None,
    cidr: str | None = None,
    cidr_ipv6: str | None = None,
    source_group_id: str | None = None,
) -> dict:
    account = get_account(session, account_id)
    if not account or account.provider != "aws":
        raise HTTPException(status_code=404, detail="aws account not found")
    client = AwsProvider(account.credentials_json, region)
    try:
        return client.add_security_group_rule(group_id, protocol, from_port, to_port, cidr, cidr_ipv6, source_group_id)
    except ClientError as exc:
        raise HTTPException(status_code=400, detail=format_exception(exc))


def remove_aws_security_group_rule(
    session: Session,
    account_id: int,
    region: str,
    group_id: str,
    protocol: str,
    from_port: int | None = None,
    to_port: int | None = None,
    cidr: str | None = None,
    cidr_ipv6: str | None = None,
    source_group_id: str | None = None,
) -> dict:
    account = get_account(session, account_id)
    if not account or account.provider != "aws":
        raise HTTPException(status_code=404, detail="aws account not found")
    client = AwsProvider(account.credentials_json, region)
    try:
        return client.remove_security_group_rule(group_id, protocol, from_port, to_port, cidr, cidr_ipv6, source_group_id)
    except ClientError as exc:
        raise HTTPException(status_code=400, detail=format_exception(exc))
