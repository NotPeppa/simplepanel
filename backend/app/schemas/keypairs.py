from typing import Literal

from pydantic import BaseModel, Field


class KeyPairCreateRequest(BaseModel):
    account_id: int
    region: str
    name: str = Field(min_length=1, max_length=255)
    resource_type: Literal["ec2", "lightsail"] = "ec2"


class KeyPairCreateResponse(BaseModel):
    key_name: str
    private_key_pem: str


class KeyPairImportRequest(BaseModel):
    account_id: int
    region: str
    name: str = Field(min_length=1, max_length=255)
    resource_type: Literal["ec2", "lightsail"]
    key_material: str = Field(min_length=1, max_length=16384)
