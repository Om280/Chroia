import json
import os
import runpy

import pytest

from chroia.config import ROOT, Settings
from chroia.security import Guard


def test_pages_served_by_vercel_get_the_same_security_headers():
    rule = json.loads((ROOT / "vercel.json").read_text())["headers"][0]
    assert {h["key"]: h["value"] for h in rule["headers"]} == Guard(None, Settings(_env_file=None, env="production")).headers


def test_vercel_entry(monkeypatch):
    for key in [k for k in os.environ if k.startswith(("CHROIA_", "VERCEL"))]:
        monkeypatch.delenv(key)
    entry = str(ROOT / "api" / "index.py")
    with pytest.raises(RuntimeError, match="CHROIA_DATABASE_URL and CHROIA_SECRET_KEY"):
        runpy.run_path(entry)
    with monkeypatch.context() as m:
        m.setattr(os, "environ", os.environ | {"CHROIA_DATABASE_URL": "postgresql://x", "CHROIA_SECRET_KEY": "k",
                                               "VERCEL_PROJECT_PRODUCTION_URL": "chroia.example", "VERCEL_URL": "chroia-1.example"})
        runpy.run_path(entry)
        assert os.environ["CHROIA_ALLOWED_HOSTS"] == "chroia-1.example,chroia.example" and os.environ["CHROIA_ENV"] == "production"
        assert os.environ["CHROIA_PINTEREST_REDIRECT_URI"] == "https://chroia.example/api/pinterest/callback"
