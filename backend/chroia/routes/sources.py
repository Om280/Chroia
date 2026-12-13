from typing import Annotated

from fastapi import APIRouter, File, Form, Query, Request, UploadFile
from fastapi.responses import FileResponse

from .. import sources
from ..errors import ApiError, not_found
from ..schemas import ComposeIn, Count, PinterestIn, Preset, Source, SourcePage, Takes, Unit, VibeIn
from ..security import IMAGE_LIMIT, Config, Repo, Session
from ..vibe.presets import presets, surprise
from .pinterest import provider

router = APIRouter()


def owned(repo, sid: str, id: str) -> dict:
    source = repo.source(sid, id)
    if source is None:
        raise not_found("source")
    return source


@router.post("/sources/image", response_model=Source)
async def image(repo: Repo, settings: Config, sid: Session, file: Annotated[UploadFile, File()],
                count: Annotated[Count, Form()] = 6, fidelity: Annotated[Unit, Form()] = 1.0):
    data = await file.read(IMAGE_LIMIT + 1)
    return sources.public(await sources.from_image(repo, settings, sid, data, file.filename, count, fidelity))


@router.post("/sources/vibe", response_model=Source)
async def vibe(body: VibeIn, repo: Repo, settings: Config, sid: Session):
    return sources.public(await sources.from_vibe(repo, settings, sid, body))


@router.post("/sources/pinterest", response_model=Source)
async def pinterest(body: PinterestIn, request: Request, repo: Repo, sid: Session):
    return sources.public(await sources.from_pinterest(repo, sid, provider(request), body))


@router.post("/sources/{id}/compose")
def compose(id: str, body: ComposeIn, repo: Repo, sid: Session) -> Takes:
    return Takes(takes=sources.compose(repo, sid, owned(repo, sid, id), body))


@router.get("/sources")
def history(repo: Repo, sid: Session, limit: Annotated[int, Query(ge=1, le=100)] = 24, before: str | None = None) -> SourcePage:
    if before is not None and not (before.isdecimal() and len(before) < 18):
        raise ApiError(422, "invalid_request", "That page of history does not exist.")
    rows = repo.sources(sid, limit + 1, int(before) if before else None)
    page = rows[:limit]
    return SourcePage(items=[sources.public(s) for s in page], next=str(page[-1]["seq"]) if len(rows) > limit else None)


@router.get("/sources/{id}", response_model=Source)
def source(id: str, repo: Repo, sid: Session):
    return sources.public(owned(repo, sid, id))


@router.delete("/sources/{id}", status_code=204)
def delete(id: str, repo: Repo, settings: Config, sid: Session) -> None:
    found = owned(repo, sid, id)
    repo.delete_source(sid, id)
    if found["thumb"]:
        (sources.thumbs(settings) / found["thumb"]).unlink(missing_ok=True)


@router.get("/sources/{id}/thumb")
def thumb(id: str, repo: Repo, settings: Config, sid: Session) -> FileResponse:
    name = owned(repo, sid, id)["thumb"]
    path = sources.thumbs(settings) / name if name else None
    if path is None or not path.is_file():
        raise not_found("thumbnail")
    return FileResponse(path, media_type="image/jpeg", headers={"cache-control": "private, max-age=86400"})


@router.get("/vibe/presets")
def vibe_presets() -> list[Preset]:
    return presets()


@router.get("/vibe/surprise")
def vibe_surprise() -> dict[str, str]:
    return {"text": surprise()}
