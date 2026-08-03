from pydantic import BaseModel, Field


class AccountCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    provider: str = Field(pattern="^(aws|do)$")
    credentials: dict


class AccountRead(BaseModel):
    id: int
    name: str
    provider: str
