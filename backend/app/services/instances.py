from datetime import datetime
import json
from botocore.exceptions import ClientError

from fastapi import HTTPException
from sqlmodel import Session, select

from app.models.entities import Instance
from app.providers.aws.client import AwsProvider
from app.providers.do.client import DoProvider
from app.services.accounts import get_account
from app.schemas.common import format_exception


def list_instances(session: Session, provider: str | None = None, account_id: int | None = None) -> list[Instance]:
    stmt = select(Instance).order_by(Instance.id.desc())
    if provider:
        stmt = stmt.where(Instance.provider == provider)
    if account_id:
        stmt = stmt.where(Instance.account_id == account_id)
    return list(session.exec(stmt).all())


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
    cidr_ipv6: str | None = None,
) -> dict:
    account = get_account(session, account_id)
    if not account or account.provider != "aws":
        raise HTTPException(status_code=404, detail="aws account not found")
    client = AwsProvider(account.credentials_json, region)
    try:
        return client.add_lightsail_firewall_rule(instance_name, protocol, from_port, to_port, cidr, cidr_ipv6)
    except ClientError as exc:
        raise HTTPException(status_code=400, detail=format_exception(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


def remove_aws_lightsail_firewall_rule(
    session: Session,
    account_id: int,
    region: str,
    instance_name: str,
    protocol: str,
    from_port: int | None = None,
    to_port: int | None = None,
    cidr: str | None = None,
    cidr_ipv6: str | None = None,
) -> dict:
    account = get_account(session, account_id)
    if not account or account.provider != "aws":
        raise HTTPException(status_code=404, detail="aws account not found")
    client = AwsProvider(account.credentials_json, region)
    try:
        return client.remove_lightsail_firewall_rule(instance_name, protocol, from_port, to_port, cidr, cidr_ipv6)
    except ClientError as exc:
        raise HTTPException(status_code=400, detail=format_exception(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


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
