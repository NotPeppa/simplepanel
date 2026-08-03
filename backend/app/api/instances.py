import json
from fastapi import APIRouter, Depends, Body
from sqlmodel import Session

from app.core.database import get_session
from app.core.security import require_api_key
from app.schemas.instances import (
    InstanceCreateRequest,
    InstanceActionRequest,
    SecurityGroupRuleAddRequest,
    SecurityGroupRuleDeleteRequest,
)
from app.services.instances import (
    list_instances,
    remove_terminated_ec2_record,
    create_instances,
    apply_action,
    add_aws_security_group_rule,
    remove_aws_security_group_rule,
    sync_account_instances,
    sync_all_instances,
    list_aws_ec2_instances_brief,
    get_aws_security_group,
    list_aws_lightsail_instances_brief,
    get_aws_lightsail_firewall,
    add_aws_lightsail_firewall_rule,
    remove_aws_lightsail_firewall_rule,
)
from app.services.jobs import create_job, update_job, add_audit_log

router = APIRouter(prefix="/api/v1/instances", tags=["instances"], dependencies=[Depends(require_api_key)])


@router.get("")
def get_instances(
    provider: str | None = None,
    account_id: int | None = None,
    session: Session = Depends(get_session),
):
    items = list_instances(session, provider=provider, account_id=account_id)
    return {
        "code": 20000,
        "message": "ok",
        "data": [
            {
                "id": x.id,
                "provider": x.provider,
                "resource_type": x.resource_type,
                "external_id": x.external_id,
                "name": x.name,
                "region": x.region,
                "status": x.status,
                "public_ipv4": x.public_ipv4,
                "public_ipv6": x.public_ipv6,
                "ipv6_enabled": x.ipv6_enabled,
                "account_id": x.account_id,
                "metadata": json.loads(x.metadata_json or "{}"),
            }
            for x in items
        ],
    }


@router.delete("/{instance_id}")
def delete_terminated_ec2_record(instance_id: int, session: Session = Depends(get_session)):
    item = remove_terminated_ec2_record(session, instance_id)
    add_audit_log(
        session,
        operator="admin",
        provider=item.provider,
        action="remove_local_record",
        target_type=item.resource_type,
        target_id=item.external_id,
        success=True,
        detail="removed terminated EC2 record from SimplePanel only",
    )
    return {
        "code": 20000,
        "message": "removed",
        "data": {"id": item.id, "external_id": item.external_id},
    }


@router.post("/create")
def post_create_instance(payload: InstanceCreateRequest, session: Session = Depends(get_session)):
    job = create_job(
        session,
        provider=payload.provider,
        action="create",
        target_type=payload.resource_type,
        target_id=str(payload.account_id),
        request_payload=payload.model_dump(),
    )
    try:
        extra = payload.extra.copy() if payload.extra else {}
        if payload.key_name:
            extra["key_name"] = payload.key_name
        created = create_instances(
            session=session,
            provider=payload.provider,
            resource_type=payload.resource_type,
            account_id=payload.account_id,
            region=payload.region,
            name=payload.name,
            image=payload.image,
            size=payload.size,
            count=payload.count,
            extra=extra,
        )
        update_job(session, job.id, "success", {"created_ids": [x.id for x in created]})
        add_audit_log(
            session,
            operator="api",
            provider=payload.provider,
            action="create",
            target_type=payload.resource_type,
            target_id=str(payload.account_id),
            success=True,
            detail=f"created={len(created)}",
        )
        return {
            "code": 20000,
            "message": "created",
            "data": {"job_id": job.id, "instance_ids": [x.id for x in created]},
        }
    except Exception as exc:
        update_job(session, job.id, "failed", {}, str(exc))
        add_audit_log(
            session,
            operator="api",
            provider=payload.provider,
            action="create",
            target_type=payload.resource_type,
            target_id=str(payload.account_id),
            success=False,
            detail=str(exc),
        )
        return {
            "code": 50000,
            "message": "创建失败",
            "data": {"error": str(exc)},
        }


@router.post("/action")
def post_instance_action(payload: InstanceActionRequest, session: Session = Depends(get_session)):
    job = create_job(
        session,
        provider="mixed",
        action=payload.action,
        target_type="instance",
        target_id=str(payload.instance_id),
        request_payload=payload.model_dump(),
    )
    try:
        result = apply_action(session, payload.instance_id, payload.action)
        update_job(session, job.id, "success", result)
        add_audit_log(
            session,
            operator="api",
            provider="mixed",
            action=payload.action,
            target_type="instance",
            target_id=str(payload.instance_id),
            success=True,
            detail="ok",
        )
        return {"code": 20000, "message": "ok", "data": {"job_id": job.id, "result": result}}
    except Exception as exc:
        update_job(session, job.id, "failed", {}, str(exc))
        add_audit_log(
            session,
            operator="api",
            provider="mixed",
            action=payload.action,
            target_type="instance",
            target_id=str(payload.instance_id),
            success=False,
            detail=str(exc),
        )
        raise


@router.post("/sync")
def post_sync_instances(
    account_id: int | None = Body(default=None, embed=True),
    session: Session = Depends(get_session),
):
    if account_id:
        items = sync_account_instances(session, account_id)
        return {"code": 20000, "message": "ok", "data": {"account_id": account_id, "count": len(items)}}
    result = sync_all_instances(session)
    return {
        "code": 20000,
        "message": "ok",
        "data": {"accounts": [{"account_id": aid, "count": len(items)} for aid, items in result.items()]},
    }


@router.get("/aws/ec2/brief")
def get_ec2_instances_brief(
    account_id: int,
    region: str,
    session: Session = Depends(get_session),
):
    items = list_aws_ec2_instances_brief(session=session, account_id=account_id, region=region)
    return {"code": 20000, "message": "ok", "data": items}


@router.get("/aws/lightsail/brief")
def get_lightsail_instances_brief(
    account_id: int,
    region: str,
    session: Session = Depends(get_session),
):
    items = list_aws_lightsail_instances_brief(session=session, account_id=account_id, region=region)
    return {"code": 20000, "message": "ok", "data": items}


@router.get("/aws/security-group")
def get_security_group(
    account_id: int,
    region: str,
    group_id: str,
    session: Session = Depends(get_session),
):
    detail = get_aws_security_group(session=session, account_id=account_id, region=region, group_id=group_id)
    return {"code": 20000, "message": "ok", "data": detail}


@router.get("/aws/lightsail/firewall")
def get_lightsail_firewall(
    account_id: int,
    region: str,
    instance_name: str,
    session: Session = Depends(get_session),
):
    detail = get_aws_lightsail_firewall(
        session=session,
        account_id=account_id,
        region=region,
        instance_name=instance_name,
    )
    return {"code": 20000, "message": "ok", "data": detail}


@router.post("/aws/security-group/rule/add")
def post_add_sg_rule(payload: SecurityGroupRuleAddRequest, session: Session = Depends(get_session)):
    result = add_aws_security_group_rule(
        session=session,
        account_id=payload.account_id,
        region=payload.region,
        group_id=payload.group_id,
        protocol=payload.protocol,
        from_port=payload.from_port,
        to_port=payload.to_port,
        cidr=payload.cidr,
        cidr_ipv6=payload.cidr_ipv6,
        source_group_id=payload.source_group_id,
    )
    add_audit_log(
        session,
        operator="api",
        provider="aws",
        action="add_sg_rule",
        target_type="security_group",
        target_id=payload.group_id,
        success=True,
        detail="ok",
    )
    return {"code": 20000, "message": "ok", "data": result}


@router.post("/aws/security-group/rule/remove")
def post_remove_sg_rule(payload: SecurityGroupRuleDeleteRequest, session: Session = Depends(get_session)):
    result = remove_aws_security_group_rule(
        session=session,
        account_id=payload.account_id,
        region=payload.region,
        group_id=payload.group_id,
        protocol=payload.protocol,
        from_port=payload.from_port,
        to_port=payload.to_port,
        cidr=payload.cidr,
        cidr_ipv6=payload.cidr_ipv6,
        source_group_id=payload.source_group_id,
    )
    add_audit_log(
        session,
        operator="api",
        provider="aws",
        action="remove_sg_rule",
        target_type="security_group",
        target_id=payload.group_id,
        success=True,
        detail="ok",
    )
    return {"code": 20000, "message": "ok", "data": result}


@router.post("/aws/lightsail/firewall/rule/add")
def post_add_lightsail_rule(payload: SecurityGroupRuleAddRequest, session: Session = Depends(get_session)):
    result = add_aws_lightsail_firewall_rule(
        session=session,
        account_id=payload.account_id,
        region=payload.region,
        instance_name=payload.group_id,
        protocol=payload.protocol,
        from_port=payload.from_port,
        to_port=payload.to_port,
        cidr=payload.cidr,
    )
    add_audit_log(
        session,
        operator="api",
        provider="aws",
        action="add_lightsail_rule",
        target_type="lightsail",
        target_id=payload.group_id,
        success=True,
        detail="ok",
    )
    return {"code": 20000, "message": "ok", "data": result}


@router.post("/aws/lightsail/firewall/rule/remove")
def post_remove_lightsail_rule(payload: SecurityGroupRuleDeleteRequest, session: Session = Depends(get_session)):
    result = remove_aws_lightsail_firewall_rule(
        session=session,
        account_id=payload.account_id,
        region=payload.region,
        instance_name=payload.group_id,
        protocol=payload.protocol,
        from_port=payload.from_port,
        to_port=payload.to_port,
        cidr=payload.cidr,
    )
    add_audit_log(
        session,
        operator="api",
        provider="aws",
        action="remove_lightsail_rule",
        target_type="lightsail",
        target_id=payload.group_id,
        success=True,
        detail="ok",
    )
    return {"code": 20000, "message": "ok", "data": result}
