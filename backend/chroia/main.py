"""Run with: uvicorn chroia.main:app --app-dir backend --port 8787"""
import logging
from contextlib import asynccontextmanager

import httpx
from fastapi import APIRouter, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from starlette.exceptions import HTTPException

from .config import Settings
from .errors import ApiError
from .pinterest.client import Pinterest
from .pinterest.oauth import OAuth
from .pinterest.sample import Sample
from .routes import color, library, pinterest, session, sources
from .security import DropQueryStrings, Guard, make_fernet
from .storage import Postgres, Repository

log = logging.getLogger("chroia")


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        logging.getLogger("httpx").setLevel(logging.WARNING)  # its INFO lines contain Pinterest image URLs
        logging.getLogger("uvicorn.access").addFilter(DropQueryStrings())
        settings.data_dir.mkdir(parents=True, exist_ok=True)
        url = settings.database_url
        repo = Postgres(url.get_secret_value()) if url else Repository(settings.data_dir / "chroia.db")
        mode, reason = settings.pinterest
        if mode == "unavailable" and settings.pinterest_client_id and reason:
            log.error("Pinterest disabled: %s", reason)
        async with httpx.AsyncClient(timeout=httpx.Timeout(10), headers={"User-Agent": "CHROIA"},
                                     limits=httpx.Limits(max_connections=32)) as http:
            app.state.settings, app.state.repo = settings, repo
            app.state.pinterest = Pinterest(OAuth(settings, repo, make_fernet(settings), http), http)
            app.state.pinterest.oauth.load_app()
            app.state.sample = Sample(settings.sample_dir)
            yield
        repo.close()

    docs = None if settings.production else "/api/openapi.json"
    app = FastAPI(title="CHROIA", lifespan=lifespan, openapi_url=docs, docs_url=None, redoc_url=None)
    app.add_middleware(Guard, settings=settings)
    _errors(app)

    api = APIRouter(prefix="/api")
    for module in (session, sources, color, library, pinterest):
        api.include_router(module.router)
    app.include_router(api)
    _frontend(app, settings)
    return app


def _errors(app: FastAPI) -> None:
    def respond(e: ApiError) -> JSONResponse:
        return JSONResponse(e.body(), e.status_code)

    @app.exception_handler(HTTPException)
    async def http_error(_: Request, e: HTTPException):
        if isinstance(e, ApiError):
            return respond(e)
        messages = {404: ("not_found", "There is nothing at this address."), 405: ("method_not_allowed", "That action is not available here.")}
        return respond(ApiError(e.status_code, *messages.get(e.status_code, ("invalid_request", "That request could not be read."))))

    @app.exception_handler(RequestValidationError)
    async def invalid(_: Request, e: RequestValidationError):
        problems = [{"field": ".".join(str(p) for p in x["loc"] if p != "body"), "message": x["msg"]} for x in e.errors()][:10]
        first = problems[0]["field"] if problems else ""
        return respond(ApiError(422, "invalid_request", _VALIDATION.get(first, "Some of that information is missing or not valid."), problems))

    @app.exception_handler(Exception)
    async def crash(request: Request, e: Exception):
        log.error("Unhandled %s on %s %s", type(e).__name__, request.method, request.url.path)
        return respond(ApiError(500, "internal_error", "Something went wrong on our side. Try again."))


_VALIDATION = {"text": "Describe the mood in 3 to 600 characters.", "file": "Choose an image to upload.",
               "count": "A palette holds 2 to 12 colours.", "colors": "A palette needs 1 to 12 colours.",
               "name": "Give it a name of up to 120 characters.", "note": "Notes are limited to 2,000 characters.",
               "client_id": "That does not look like an app id. Copy the number shown on your app's page at Pinterest.",
               "client_secret": "That does not look like an app secret key. Copy it again from your app's page at Pinterest."}


def _frontend(app: FastAPI, settings: Settings) -> None:
    root = settings.frontend_dist.resolve()

    @app.get("/{path:path}", include_in_schema=False)
    async def spa(path: str):
        file = (root / path).resolve()
        if path == "api" or path.startswith("api/") or not file.is_relative_to(root) or not (root / "index.html").is_file():
            raise HTTPException(404)
        if path and file.is_file():
            hashed = path.startswith("assets/")
            return FileResponse(file, headers={"cache-control": "public, max-age=31536000, immutable" if hashed else "no-cache"})
        if path.startswith("assets/"):
            raise HTTPException(404)
        return FileResponse(root / "index.html", headers={"cache-control": "no-cache"})


app = create_app()
