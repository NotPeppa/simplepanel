from pydantic import BaseModel


class ApiResponse(BaseModel):
    code: int = 20000
    message: str = "ok"
    data: dict | list | None = None


def format_exception(exc: Exception) -> str:
    return str(exc)
