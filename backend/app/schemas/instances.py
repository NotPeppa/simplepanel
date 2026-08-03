from typing import Optional
from pydantic import BaseModel, Field


class InstanceCreateRequest(BaseModel):
    provider: str = Field(pattern="^(aws|do)$")
    resource_type: str = Field(pattern="^(ec2|lightsail|droplet)$")
    account_id: int
    region: str
    name: str
    image: str
    size: str
    count: int = 1
    key_name: Optional[str] = None
    extra: dict = {}


class InstanceActionRequest(BaseModel):
    action: str = Field(pattern="^(start|stop|terminate|enable_ipv6)$")
    instance_id: int


class InstanceRead(BaseModel):
    id: int
    provider: str
    resource_type: str
    external_id: str
    name: str
    region: str
    status: str
    public_ipv4: str
    public_ipv6: str
    ipv6_enabled: bool
    account_id: int


class SecurityGroupRuleAddRequest(BaseModel):
    account_id: int
    region: str
    group_id: str
    protocol: str = "tcp"
    from_port: Optional[int] = None
    to_port: Optional[int] = None
    cidr: Optional[str] = None
    cidr_ipv6: Optional[str] = None
    source_group_id: Optional[str] = None


class SecurityGroupRuleDeleteRequest(BaseModel):
    account_id: int
    region: str
    group_id: str
    protocol: str = "tcp"
    from_port: Optional[int] = None
    to_port: Optional[int] = None
    cidr: Optional[str] = None
    cidr_ipv6: Optional[str] = None
    source_group_id: Optional[str] = None


class DoEnableIPv6Request(BaseModel):
    account_id: int
    droplet_id: int
