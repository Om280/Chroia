from fastapi import APIRouter

from .. import engine, insight
from ..errors import ApiError
from ..schemas import Color, ColorsIn, ColorsOut, CompareIn, HarmonyIn, HarmonyOut, RegenerateIn, Side, Takes
from ..security import Repo, Session
from ..sources import takes_for
from .sources import owned

router = APIRouter(prefix="/color")


@router.post("/regenerate")
def regenerate(body: RegenerateIn, repo: Repo, sid: Session) -> ColorsOut:
    if not body.source_id:
        return ColorsOut(colors=insight.regenerate(body.colors, body.seed))
    source = owned(repo, sid, body.source_id)
    locked = {i: c.hex for i, c in enumerate(body.colors) if c.locked}
    count = max(2, len(body.colors))
    take = takes_for(source, count, source["fidelity"], body.seed, locked, "faithful" if source.get("scene") else "composed")[0]
    return ColorsOut(colors=insight.fill(body.colors, [c.hex for c in take.colors]))


@router.post("/harmony")
def harmony(body: HarmonyIn, sid: Session) -> HarmonyOut:
    return HarmonyOut(colors=engine.call(engine.native.harmony, body.base, body.scheme, body.count, body.seed))


@router.post("/variations")
def variations(body: ColorsIn, sid: Session) -> Takes:
    return Takes(takes=insight.variations(body.colors))


@router.post("/report")
def report(body: ColorsIn, sid: Session) -> dict:
    return insight.report(body.colors)


@router.post("/compare")
def compare(body: CompareIn, repo: Repo, sid: Session) -> dict:
    def colors(side: Side) -> list[Color]:
        if bool(side.colors) == bool(side.source_id):
            raise ApiError(422, "invalid_request", "Each side needs either colours or a source.")
        if side.colors:
            return side.colors
        return [Color(**c) for c in owned(repo, sid, side.source_id)["takes"][0]["colors"]]

    return insight.compare(colors(body.a), colors(body.b))
