import io
import json
import os

import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw

from chroia.config import Settings
from chroia.main import create_app


def picture(*colors: str, size=(320, 240), fmt="JPEG") -> bytes:
    """Vertical bands with a little shading, so there is something to cluster."""
    im = Image.new("RGB", size)
    draw = ImageDraw.Draw(im)
    band = size[0] / len(colors)
    for i, c in enumerate(colors):
        draw.rectangle([i * band, 0, (i + 1) * band, size[1]], fill=c)
    out = io.BytesIO()
    im.save(out, fmt)
    return out.getvalue()


class Browser(TestClient):
    """A client that behaves like the frontend: one session, CSRF header on every request."""

    def open(self):
        self.info = self.get("/api/session").json()
        self.headers["X-CSRF-Token"] = self.info["csrf_token"]
        return self


@pytest.fixture
def settings(tmp_path, monkeypatch):
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    samples = tmp_path / "samples"
    samples.mkdir()
    pins = []
    for i, colors in enumerate([("#1d2b4f", "#d9a441"), ("#9caf94", "#f3e8cf"), ("#bf6a4a", "#5e4632")]):
        (samples / f"{i}.jpg").write_bytes(picture(*colors))
        pins.append({"id": f"p{i}", "file": f"{i}.jpg", "title": f"Study {i}", "description": "", "width": 320, "height": 240,
                     "credit": "Test credit", "source_url": f"https://example.org/{i}"})
    (samples / "secret.txt").write_text("no")
    (samples / "manifest.json").write_text(json.dumps({"boards": [
        {"id": "b1", "name": "Harbour", "description": "Boats", "pins": pins}, {"id": "b2", "name": "Empty", "description": "", "pins": []}]}))
    return Settings(_env_file=None, data_dir=tmp_path / "data", allowed_hosts="testserver", sample_dir=samples,
                    frontend_dist=tmp_path / "dist", secret_key="test-secret", pinterest_mode="sample",
                    database_url=os.environ.get("CHROIA_TEST_DATABASE_URL"))  # never a database people use


@pytest.fixture
def app(settings):
    return create_app(settings)


@pytest.fixture
def client(app):
    with Browser(app) as c:
        yield c.open()


@pytest.fixture
def stranger(app, client):
    """Another browser on the same running app."""
    return Browser(app).open()
