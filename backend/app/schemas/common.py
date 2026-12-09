from datetime import datetime, timezone

from pydantic import BaseModel


class ApiResponse(BaseModel):
    code: int = 20000
    message: str = "ok"
    data: dict | list | None = None


def format_exception(exc: Exception) -> str:
    return str(exc)


def format_utc_iso(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc).isoformat().replace("+00:00", "Z")
    return dt.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
