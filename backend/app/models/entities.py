from datetime import datetime
from typing import Optional

from sqlmodel import SQLModel, Field


class CloudAccount(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    name: str = Field(index=True, max_length=100)
    provider: str = Field(index=True, max_length=20)  # aws | do
    credentials_json: str
    created_at: datetime = Field(default_factory=datetime.utcnow, nullable=False)
    updated_at: datetime = Field(default_factory=datetime.utcnow, nullable=False)


class InstanceOptionsCache(SQLModel, table=True):
    cache_key: str = Field(primary_key=True, max_length=512)
    account_id: int = Field(index=True, foreign_key="cloudaccount.id")
    resource_type: str = Field(index=True, max_length=30)
    region: str = Field(index=True, max_length=50)
    payload_json: str
    updated_at: datetime = Field(default_factory=datetime.utcnow, nullable=False)


class Instance(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    provider: str = Field(index=True, max_length=20)  # aws | do
    resource_type: str = Field(index=True, max_length=30)  # ec2 | lightsail | droplet
    external_id: str = Field(index=True, max_length=128)
    name: str = Field(index=True, max_length=120)
    region: str = Field(index=True, max_length=50)
    status: str = Field(index=True, max_length=30)
    public_ipv4: str = Field(default="", max_length=64)
    public_ipv6: str = Field(default="", max_length=128)
    ipv6_enabled: bool = Field(default=False)
    account_id: int = Field(index=True, foreign_key="cloudaccount.id")
    metadata_json: str = Field(default="{}")
    created_at: datetime = Field(default_factory=datetime.utcnow, nullable=False)
    updated_at: datetime = Field(default_factory=datetime.utcnow, nullable=False)


class OperationJob(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    provider: str = Field(index=True, max_length=20)
    action: str = Field(index=True, max_length=40)
    target_type: str = Field(index=True, max_length=30)
    target_id: str = Field(index=True, max_length=128)
    status: str = Field(default="pending", index=True, max_length=20)  # pending/running/success/failed
    request_payload: str = Field(default="{}")
    result_payload: str = Field(default="{}")
    error_message: str = Field(default="")
    created_at: datetime = Field(default_factory=datetime.utcnow, nullable=False)
    updated_at: datetime = Field(default_factory=datetime.utcnow, nullable=False)


class AuditLog(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    operator: str = Field(default="admin", index=True, max_length=80)
    provider: str = Field(index=True, max_length=20)
    action: str = Field(index=True, max_length=40)
    target_type: str = Field(index=True, max_length=30)
    target_id: str = Field(index=True, max_length=128)
    success: bool = Field(default=True, index=True)
    detail: str = Field(default="")
    created_at: datetime = Field(default_factory=datetime.utcnow, nullable=False)
