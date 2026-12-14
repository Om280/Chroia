"""Vercel's way in. Locally CHROIA starts from chroia.main, see scripts/dev.ps1."""
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))

# Without these, visitors' work would go to a disk Vercel throws away, or tokens would be sealed with a key that is.
if missing := [k for k in ("CHROIA_DATABASE_URL", "CHROIA_SECRET_KEY") if not os.environ.get(k)]:
    raise RuntimeError(f"Set {' and '.join(missing)} in the Vercel project's environment variables, then deploy again.")

site = os.environ.get("VERCEL_PROJECT_PRODUCTION_URL", "")
hosts = {site, os.environ.get("VERCEL_URL", ""), os.environ.get("VERCEL_BRANCH_URL", "")} - {""}
for key, value in {
    "CHROIA_ENV": "production",
    "CHROIA_DATA_DIR": "/tmp/chroia",
    "CHROIA_ALLOWED_HOSTS": ",".join(sorted(hosts)),
    "CHROIA_FRONTEND_URL": f"https://{site}",
    "CHROIA_PINTEREST_REDIRECT_URI": f"https://{site}/api/pinterest/callback",
}.items():
    os.environ.setdefault(key, value)

from chroia.main import app  # noqa: E402, F401
