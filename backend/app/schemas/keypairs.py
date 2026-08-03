from pydantic import BaseModel, Field


class KeyPairCreateRequest(BaseModel):
    account_id: int
    region: str
    name: str = Field(min_length=1, max_length=255)


class KeyPairCreateResponse(BaseModel):
    key_name: str
    private_key_pem: str
