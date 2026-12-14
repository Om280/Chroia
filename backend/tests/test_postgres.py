"""Runs only against a throwaway Postgres: set CHROIA_TEST_DATABASE_URL. The rest of the suite then uses it too."""
import json
import os
from concurrent.futures import ThreadPoolExecutor

import pytest

from chroia.storage import Postgres, new_id

URL = os.environ.get("CHROIA_TEST_DATABASE_URL")
pytestmark = pytest.mark.skipif(not URL, reason="needs CHROIA_TEST_DATABASE_URL")


def test_processes_can_start_together():
    with ThreadPoolExecutor(3) as pool:
        for repo in pool.map(lambda _: Postgres(URL), range(3)):
            repo.close()


def test_only_unused_sessions_are_cleaned_up():
    repo, old, kept, back = Postgres(URL), new_id(), new_id(), new_id()
    for sid in (old, kept, back):
        repo.create_session(sid)
    source = repo.add_source(old, "image", "Old", {}, b"jpeg")
    repo._run("UPDATE sessions SET seen_at = now() - interval '181 days' WHERE id IN (?, ?)", old, back)
    repo.touch_session(back)
    repo.close()
    repo = Postgres(URL)
    assert [repo.session_exists(s) for s in (old, kept, back)] == [False, True, True]
    assert repo._one("SELECT 1 FROM thumbs WHERE source_id = ?", source["id"]) is None
    repo.close()


def test_a_dropped_connection_is_replaced():
    repo = Postgres(URL)
    with repo._pool.connection() as db:
        db.execute("SELECT 1")
        raw = db
    raw.pgconn.finish()  # what an idle database does to its clients
    assert repo.session_exists("nobody") is False
    repo.close()


def test_changes_to_one_source_do_not_overwrite_each_other():
    a, b, sid = Postgres(URL), Postgres(URL), new_id()
    a.create_session(sid)
    id = a.add_source(sid, "vibe", "Both", {})["id"]
    with ThreadPoolExecutor(8) as pool:
        list(pool.map(lambda i: (a, b)[i % 2].update_source(sid, id, {f"k{i}": i}), range(12)))
    row = a._one("SELECT data FROM sources WHERE id = ?", id)
    assert json.loads(row["data"]) == {f"k{i}": i for i in range(12)}
    a.close(), b.close()
