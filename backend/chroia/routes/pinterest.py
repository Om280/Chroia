from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query, Request
from fastapi.responses import FileResponse, RedirectResponse

from ..config import AppKeys
from ..errors import ApiError
from ..pinterest.client import Pinterest
from ..pinterest.sample import Sample
from ..schemas import BoardPage, PinPage, PinterestSetupIn, PinterestStatus
from ..security import Config, Repo, Session, digest, from_this_computer

router = APIRouter(prefix="/pinterest")

Bookmark = Annotated[str | None, Query(max_length=2000)]
BoardId = Annotated[str, Path(pattern=r"^[A-Za-z0-9_-]{1,64}$")]


def provider(request: Request) -> Pinterest | Sample:
    mode, reason = request.app.state.settings.pinterest
    if mode == "unavailable":
        raise ApiError(503, "pinterest_not_configured", reason)
    return request.app.state.pinterest if mode == "live" else request.app.state.sample


async def status_of(request: Request, sid: str) -> PinterestStatus:
    settings = request.app.state.settings
    mode, reason = settings.pinterest
    setup = {"setup": settings.pinterest_setup, "redirect_uri": settings.pinterest_redirect_uri if settings.pinterest_setup else None}
    if mode == "live":
        return PinterestStatus(**await request.app.state.pinterest.status(sid), **setup)
    return PinterestStatus(mode=mode, connected=False, username=None, scopes=[], reason=reason, **setup)


@router.get("/status")
async def status(request: Request, sid: Session) -> PinterestStatus:
    return await status_of(request, sid)


async def may_set_up(request: Request, settings: Config, sid: Session) -> str:
    if not settings.pinterest_setup:
        raise ApiError(403, "pinterest_setup_closed", "Pinterest is set up by whoever runs this installation.")
    if not from_this_computer(request):
        raise ApiError(403, "pinterest_setup_closed", "Pinterest can only be set up on the computer that runs CHROIA.")
    return sid


SetupSession = Annotated[str, Depends(may_set_up)]


@router.post("/setup")
async def set_up(body: PinterestSetupIn, request: Request, sid: SetupSession) -> PinterestStatus:
    await request.app.state.pinterest.oauth.set_app(AppKeys(body.client_id, body.client_secret))
    return await status_of(request, sid)


@router.delete("/setup")
async def forget_setup(request: Request, settings: Config, sid: SetupSession) -> PinterestStatus:
    if settings.pinterest_setup != "saved":
        raise ApiError(403, "pinterest_setup_closed", "There are no saved Pinterest keys to forget.")
    await request.app.state.pinterest.oauth.forget_app(sid)
    return await status_of(request, sid)


def _back(request: Request, outcome: str, port: str | int | None = None) -> RedirectResponse:
    """In development the interface is on 5173 (Vite) or 8787 (built), so people return to the port they came from."""
    settings = request.app.state.settings
    home = (f"http://{request.url.hostname}:{port}" if port and not settings.production
            else settings.frontend_url.rstrip("/"))
    return RedirectResponse(f"{home}/inspiration?pinterest={outcome}", 302)


@router.get("/connect")
async def connect(request: Request, settings: Config, sid: Session) -> RedirectResponse:
    if settings.pinterest[0] != "live":
        return _back(request, "pinterest_not_configured", request.url.port)
    if not sid:
        return _back(request, "pinterest_expired", request.url.port)
    return RedirectResponse(request.app.state.pinterest.oauth.authorize_url(sid, request.url.port), 302)


@router.get("/callback")
async def callback(request: Request, settings: Config, repo: Repo, sid: Session,
                   state: Annotated[str, Query(max_length=200)] = "", code: Annotated[str, Query(max_length=2000)] = "",
                   error: Annotated[str, Query(max_length=200)] = "") -> RedirectResponse:
    if settings.pinterest[0] != "live":
        return _back(request, "pinterest_not_configured")
    if not sid or not repo.take_state(sid, digest(state)):  # unknown, replayed, expired or from another browser
        return _back(request, "pinterest_expired")
    port = state.rpartition(".")[2]  # safe to use: only a state this server issued gets here
    if error or not code:
        return _back(request, "pinterest_denied", port)
    try:
        await request.app.state.pinterest.connect(sid, code)
    except ApiError as e:
        return _back(request, e.code, port)
    return _back(request, "connected", port)


@router.post("/disconnect")
async def disconnect(request: Request, sid: Session) -> PinterestStatus:
    await request.app.state.pinterest.disconnect(sid)  # wipes locally in every mode
    return await status_of(request, sid)


@router.get("/boards")
async def boards(request: Request, sid: Session, bookmark: Bookmark = None,
                 q: Annotated[str | None, Query(max_length=200)] = None) -> BoardPage:
    source = provider(request)
    return source.boards(bookmark, q) if isinstance(source, Sample) else await source.boards(sid, bookmark, q)


@router.get("/boards/{id}/pins")
async def pins(request: Request, id: BoardId, sid: Session, bookmark: Bookmark = None) -> PinPage:
    source = provider(request)
    return source.board_pins(id, bookmark) if isinstance(source, Sample) else await source.board_pins(sid, id, bookmark)


@router.get("/pins/search")
async def search(request: Request, sid: Session, q: Annotated[str, Query(min_length=1, max_length=200)],
                 bookmark: Bookmark = None) -> PinPage:
    source = provider(request)
    return source.search_pins(q, bookmark) if isinstance(source, Sample) else await source.search_pins(sid, q, bookmark)


@router.get("/sample/{file}")
def sample_image(request: Request, file: str) -> FileResponse:
    if request.app.state.settings.pinterest[0] != "sample":
        raise ApiError(404, "not_found", "That sample image no longer exists.")
    return FileResponse(request.app.state.sample.file(file), headers={"cache-control": "private, max-age=86400"})
