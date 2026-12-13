"""Saved palettes and collections."""
from typing import Annotated

from fastapi import APIRouter, Query

from ..errors import not_found
from ..schemas import Collection, CollectionIn, Id, PaletteIn, PalettePatch, SavedPalette
from ..security import Repo, Session
from .sources import owned

router = APIRouter()


def _check_collection(repo, sid: str, id: str | None) -> None:
    if id is not None and repo.collection(sid, id) is None:
        raise not_found("collection")


@router.get("/palettes")
def palettes(repo: Repo, sid: Session, collection_id: Id | None = None,
             q: Annotated[str | None, Query(max_length=120)] = None) -> list[SavedPalette]:
    return repo.palettes(sid, collection_id, q)


@router.post("/palettes", status_code=201)
def save(body: PaletteIn, repo: Repo, sid: Session) -> SavedPalette:
    source = owned(repo, sid, body.source_id) if body.source_id else None
    _check_collection(repo, sid, body.collection_id)
    return repo.add_palette(sid, body.name, [c.model_dump() for c in body.colors], body.note, source, body.collection_id)


@router.patch("/palettes/{id}")
def update(id: str, body: PalettePatch, repo: Repo, sid: Session) -> SavedPalette:
    changes = body.model_dump(exclude_unset=True)
    _check_collection(repo, sid, changes.get("collection_id"))
    palette = repo.update_palette(sid, id, changes)
    if palette is None:
        raise not_found("palette")
    return palette


@router.delete("/palettes/{id}", status_code=204)
def delete(id: str, repo: Repo, sid: Session) -> None:
    if not repo.delete_palette(sid, id):
        raise not_found("palette")


@router.get("/collections")
def collections(repo: Repo, sid: Session) -> list[Collection]:
    return repo.collections(sid)


@router.post("/collections", status_code=201)
def create_collection(body: CollectionIn, repo: Repo, sid: Session) -> Collection:
    return repo.add_collection(sid, body.name)


@router.patch("/collections/{id}")
def rename_collection(id: str, body: CollectionIn, repo: Repo, sid: Session) -> Collection:
    collection = repo.rename_collection(sid, id, body.name)
    if collection is None:
        raise not_found("collection")
    return collection


@router.delete("/collections/{id}", status_code=204)
def delete_collection(id: str, repo: Repo, sid: Session) -> None:
    if not repo.delete_collection(sid, id):
        raise not_found("collection")
