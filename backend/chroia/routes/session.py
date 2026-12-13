import json
from typing import Annotated

from fastapi import APIRouter, Body, Request, Response

from ..errors import ApiError
from ..schemas import SessionOut
from ..security import Config, Repo, Session, ensure_session
from .pinterest import status_of

router = APIRouter()


@router.get("/session")
async def session(request: Request, response: Response, repo: Repo, settings: Config) -> SessionOut:
    sid, csrf = ensure_session(request, response, repo, settings)
    return SessionOut(csrf_token=csrf, llm_available=settings.llm_available, pinterest=await status_of(request, sid),
                      preferences=repo.preferences(sid))


@router.put("/preferences")
def preferences(body: Annotated[dict[str, str | bool | int | float | None], Body()], repo: Repo, sid: Session) -> dict:
    if len(json.dumps(body).encode()) > 8192:
        raise ApiError(413, "preferences_too_large", "Preferences are limited to 8 KB.")
    repo.set_preferences(sid, body)
    return body
