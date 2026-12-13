"""Development boards read from disk and served in the live route shapes. Never presented as a connected account."""
import json
from pathlib import Path

from ..errors import ApiError, not_found

PAGE = 50


class Sample:
    def __init__(self, folder: Path):
        self.folder = folder

    def _boards(self) -> list[dict]:
        try:
            return json.loads((self.folder / "manifest.json").read_text("utf-8"))["boards"]
        except (OSError, ValueError, KeyError):
            return []

    def file(self, name: str) -> Path:
        """Only names listed in the manifest resolve, and only inside the folder."""
        listed = any(p["file"] == name for b in self._boards() for p in b["pins"])
        path = (self.folder / name).resolve()
        if not listed or not path.is_relative_to(self.folder.resolve()) or not path.is_file():
            raise not_found("sample image")
        return path

    @staticmethod
    def _pin(p: dict, board_id: str) -> dict:
        credit = p.get("credit") or ""
        return {"id": p["id"], "title": p.get("title") or "",
                "description": ". ".join(filter(None, [p.get("description"), credit])),
                "alt_text": p.get("title") or "", "image_url": f"/api/pinterest/sample/{p['file']}",
                "image_width": p.get("width"), "image_height": p.get("height"), "dominant_color": None,
                "media_type": "image", "board_id": board_id, "url": p.get("source_url") or "", "analysable": True}

    def boards(self, bookmark: str | None, q: str | None) -> dict:
        found = []
        for b in self._boards():
            if q and q.lower() not in f"{b['name']} {b.get('description', '')}".lower():
                continue
            urls = [f"/api/pinterest/sample/{p['file']}" for p in b["pins"]]
            found.append({"id": b["id"], "name": b["name"], "description": b.get("description") or "",
                          "pin_count": len(b["pins"]), "privacy": "SAMPLE", "cover_url": urls[0] if urls else None,
                          "thumbnail_urls": urls[1:5], "url": ""})
        return _page(found, bookmark)

    def board(self, board_id: str) -> tuple[str, list[dict]]:
        for b in self._boards():
            if b["id"] == board_id:
                return b["name"], [self._pin(p, board_id) for p in b["pins"]]
        raise not_found("board")

    def board_pins(self, board_id: str, bookmark: str | None) -> dict:
        return _page(self.board(board_id)[1], bookmark)

    def search_pins(self, q: str, bookmark: str | None) -> dict:
        return _page([p for p in self._all() if q.lower() in f"{p['title']} {p['description']}".lower()], bookmark)

    def _all(self) -> list[dict]:
        return [self._pin(p, b["id"]) for b in self._boards() for p in b["pins"]]

    def pins(self, ids: list[str]) -> list[dict | None]:
        known = {p["id"]: p for p in self._all()}
        return [known.get(i) for i in ids]

    def image(self, pin: dict) -> bytes | None:
        try:
            return self.file(pin["image_url"].rsplit("/", 1)[1]).read_bytes()
        except (OSError, ApiError):
            return None


def _page(items: list, bookmark: str | None) -> dict:
    start = int(bookmark) if bookmark and bookmark.isdecimal() else 0
    end = start + PAGE
    return {"items": items[start:end], "bookmark": str(end) if end < len(items) else None}
