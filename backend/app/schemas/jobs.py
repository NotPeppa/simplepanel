from pydantic import BaseModel


class JobRead(BaseModel):
    id: int
    provider: str
    action: str
    target_type: str
    target_id: str
    status: str
    result_payload: str
    error_message: str
