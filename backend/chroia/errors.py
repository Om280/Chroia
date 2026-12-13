from typing import Any

from starlette.exceptions import HTTPException


class ApiError(HTTPException):
    """An error whose message is written for the person using CHROIA."""

    def __init__(self, status: int, code: str, message: str, detail: Any = None):
        super().__init__(status, message)
        self.code, self.message, self.extra = code, message, detail

    def body(self) -> dict:
        error = {"code": self.code, "message": self.message}
        if self.extra is not None:
            error["detail"] = self.extra
        return {"error": error}


def not_found(what: str) -> ApiError:
    return ApiError(404, "not_found", f"That {what} no longer exists.")
