"""All SQL lives here. Every read and write of user data takes the session id, so isolation cannot be forgotten."""
import json
import secrets
import sqlite3
import threading
import time
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path

SCHEMA = """
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY, created_at TEXT NOT NULL, preferences TEXT NOT NULL DEFAULT '{}');
CREATE TABLE IF NOT EXISTS sources (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  kind TEXT NOT NULL, title TEXT NOT NULL, created_at TEXT NOT NULL, thumb TEXT, data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS sources_session ON sources(session_id, seq);
CREATE TABLE IF NOT EXISTS thumbs (
  source_id TEXT PRIMARY KEY REFERENCES sources(id) ON DELETE CASCADE, data BLOB NOT NULL);
CREATE TABLE IF NOT EXISTS collections (
  id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  name TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS collections_session ON collections(session_id);
CREATE TABLE IF NOT EXISTS palettes (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  name TEXT NOT NULL, colors TEXT NOT NULL, note TEXT NOT NULL DEFAULT '',
  source_id TEXT REFERENCES sources(id) ON DELETE SET NULL, source_kind TEXT, source_title TEXT,
  collection_id TEXT REFERENCES collections(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS palettes_session ON palettes(session_id, seq);
CREATE TABLE IF NOT EXISTS oauth_states (
  state_hash TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE, expires_at REAL NOT NULL);
CREATE TABLE IF NOT EXISTS pinterest_tokens (
  session_id TEXT PRIMARY KEY REFERENCES sessions(id) ON DELETE CASCADE, sealed BLOB NOT NULL);
"""
UNUSED_DAYS = 180

PALETTE = """SELECT p.*, s.thumb AS source_thumb FROM palettes p LEFT JOIN sources s ON s.id = p.source_id
             WHERE p.session_id = ?"""


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def new_id() -> str:
    return secrets.token_hex(12)


class Repository:
    _FOR_UPDATE = ""  # sqlite has one writer at a time anyway

    # shortcut: one locked connection, use Postgres below when one process is no longer enough
    def __init__(self, path: Path):
        path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._db = sqlite3.connect(path, check_same_thread=False)
        self._db.row_factory = sqlite3.Row
        self._db.execute("PRAGMA journal_mode=WAL")
        self._db.execute("PRAGMA foreign_keys=ON")
        self._db.executescript(SCHEMA)

    def close(self) -> None:
        self._db.close()

    @contextmanager
    def _tx(self):
        """One transaction: yields execute(sql, args), commits on success and rolls back on an exception."""
        with self._lock, self._db:
            yield self._db.execute

    def _run(self, sql: str, *args) -> int:
        with self._tx() as execute:
            return execute(sql, args).rowcount

    def _all(self, sql: str, *args) -> list:
        with self._tx() as execute:
            return execute(sql, args).fetchall()

    def _one(self, sql: str, *args):
        return next(iter(self._all(sql, *args)), None)

    # sessions

    def create_session(self, sid: str) -> None:
        self._run("INSERT INTO sessions (id, created_at) VALUES (?, ?)", sid, now())

    def session_exists(self, sid: str) -> bool:
        return self._one("SELECT 1 FROM sessions WHERE id = ?", sid) is not None

    def touch_session(self, sid: str) -> None:
        """A local library is never cleaned up, so nothing to record here."""

    def preferences(self, sid: str) -> dict:
        row = self._one("SELECT preferences FROM sessions WHERE id = ?", sid)
        return json.loads(row["preferences"]) if row else {}

    def set_preferences(self, sid: str, value: dict) -> None:
        self._run("UPDATE sessions SET preferences = ? WHERE id = ?", json.dumps(value), sid)

    # sources: `data` holds takes, fidelity, count, analysis, brief, pinterest and the private vibe scene

    @staticmethod
    def _source(row: sqlite3.Row) -> dict:
        return {**json.loads(row["data"]), "id": row["id"], "seq": row["seq"], "kind": row["kind"],
                "title": row["title"], "created_at": row["created_at"], "thumb": row["thumb"]}

    def add_source(self, sid: str, kind: str, title: str, data: dict, thumb: bytes | None = None) -> dict:
        id = new_id()
        with self._tx() as execute:
            execute("INSERT INTO sources (id, session_id, kind, title, created_at, thumb, data) VALUES (?,?,?,?,?,?,?)",
                    (id, sid, kind, title, now(), "jpg" if thumb else None, json.dumps(data)))
            if thumb:
                execute("INSERT INTO thumbs VALUES (?, ?)", (id, thumb))
        return self.source(sid, id)

    def source(self, sid: str, id: str) -> dict | None:
        row = self._one("SELECT * FROM sources WHERE session_id = ? AND id = ?", sid, id)
        return self._source(row) if row else None

    def thumb(self, sid: str, id: str) -> bytes | None:
        row = self._one("SELECT t.data FROM thumbs t JOIN sources s ON s.id = t.source_id WHERE s.session_id = ? AND s.id = ?", sid, id)
        return row["data"] if row else None

    def sources(self, sid: str, limit: int, before: int | None) -> list[dict]:
        return [self._source(r) for r in self._all(
            "SELECT * FROM sources WHERE session_id = ? AND (? IS NULL OR seq < ?) ORDER BY seq DESC LIMIT ?",
            sid, before, before, limit)]

    def update_source(self, sid: str, id: str, changes: dict) -> None:
        with self._tx() as execute:
            row = execute(f"SELECT data FROM sources WHERE session_id = ? AND id = ?{self._FOR_UPDATE}", (sid, id)).fetchone()
            if row:
                data = json.dumps({**json.loads(row["data"]), **changes})
                execute("UPDATE sources SET data = ? WHERE session_id = ? AND id = ?", (data, sid, id))

    def delete_source(self, sid: str, id: str) -> bool:
        return self._run("DELETE FROM sources WHERE session_id = ? AND id = ?", sid, id) > 0

    # palettes

    @staticmethod
    def _palette(row: sqlite3.Row) -> dict:
        out = {k: row[k] for k in row.keys() if k not in ("seq", "session_id", "source_thumb")}
        out["colors"] = json.loads(row["colors"])
        out["source_thumb_url"] = f"/api/sources/{row['source_id']}/thumb" if row["source_thumb"] else None
        return out

    def add_palette(self, sid: str, name: str, colors: list[dict], note: str, source: dict | None,
                    collection_id: str | None) -> dict:
        id, t = new_id(), now()
        source = source or {"id": None, "kind": None, "title": None}
        self._run("""INSERT INTO palettes (id, session_id, name, colors, note, source_id, source_kind, source_title,
                     collection_id, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)""",
                  id, sid, name, json.dumps(colors), note, source["id"], source["kind"], source["title"],
                  collection_id, t, t)
        return self.palette(sid, id)

    def palette(self, sid: str, id: str) -> dict | None:
        row = self._one(PALETTE + " AND p.id = ?", sid, id)
        return self._palette(row) if row else None

    def palettes(self, sid: str, collection_id: str | None, q: str | None) -> list[dict]:
        like = None if not q else "%" + q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
        return [self._palette(r) for r in self._all(
            PALETTE + r""" AND (? IS NULL OR p.collection_id = ?)
              AND (? IS NULL OR lower(p.name) LIKE lower(?) ESCAPE '\' OR lower(p.note) LIKE lower(?) ESCAPE '\'
                   OR lower(p.colors) LIKE lower(?) ESCAPE '\')
              ORDER BY p.seq DESC""", sid, collection_id, collection_id, like, like, like, like)]

    def update_palette(self, sid: str, id: str, changes: dict) -> dict | None:
        allowed = {"name", "colors", "note", "collection_id"}
        assert changes.keys() <= allowed
        values = {k: json.dumps(v) if k == "colors" else v for k, v in changes.items()} | {"updated_at": now()}
        self._run(f"UPDATE palettes SET {', '.join(f'{k} = ?' for k in values)} WHERE session_id = ? AND id = ?",
                  *values.values(), sid, id)
        return self.palette(sid, id)

    def delete_palette(self, sid: str, id: str) -> bool:
        return self._run("DELETE FROM palettes WHERE session_id = ? AND id = ?", sid, id) > 0

    # collections

    def collections(self, sid: str, id: str | None = None) -> list[dict]:
        return [dict(r) for r in self._all(
            """SELECT c.id, c.name, c.created_at, (SELECT COUNT(*) FROM palettes p WHERE p.collection_id = c.id) AS palette_count
               FROM collections c WHERE c.session_id = ? AND (? IS NULL OR c.id = ?) ORDER BY c.created_at, c.rowid""",
            sid, id, id)]

    def collection(self, sid: str, id: str) -> dict | None:
        return next(iter(self.collections(sid, id)), None)

    def add_collection(self, sid: str, name: str) -> dict:
        id = new_id()
        self._run("INSERT INTO collections (id, session_id, name, created_at) VALUES (?,?,?,?)", id, sid, name, now())
        return self.collection(sid, id)

    def rename_collection(self, sid: str, id: str, name: str) -> dict | None:
        self._run("UPDATE collections SET name = ? WHERE session_id = ? AND id = ?", name, sid, id)
        return self.collection(sid, id)

    def delete_collection(self, sid: str, id: str) -> bool:
        return self._run("DELETE FROM collections WHERE session_id = ? AND id = ?", sid, id) > 0

    # Pinterest

    def add_state(self, sid: str, state_hash: str, ttl: float) -> None:
        self._run("DELETE FROM oauth_states WHERE expires_at < ?", time.time())
        self._run("INSERT INTO oauth_states VALUES (?, ?, ?)", state_hash, sid, time.time() + ttl)

    def take_state(self, sid: str, state_hash: str) -> bool:
        """One-time use: the row is gone after the first call, whatever the outcome."""
        return self._run("DELETE FROM oauth_states WHERE state_hash = ? AND session_id = ? AND expires_at >= ?",
                         state_hash, sid, time.time()) > 0

    def sealed_tokens(self, sid: str) -> bytes | None:
        row = self._one("SELECT sealed FROM pinterest_tokens WHERE session_id = ?", sid)
        return row["sealed"] if row else None

    def set_sealed_tokens(self, sid: str, sealed: bytes | None) -> None:
        if sealed is None:
            self._run("DELETE FROM pinterest_tokens WHERE session_id = ?", sid)
        else:
            self._run("INSERT INTO pinterest_tokens VALUES (?, ?) ON CONFLICT (session_id) DO UPDATE SET sealed = excluded.sealed", sid, sealed)

    def forget_pinterest(self) -> None:
        """Every session's tokens and pending connections: they belong to an app that is no longer used."""
        with self._tx() as execute:
            execute("DELETE FROM pinterest_tokens")
            execute("DELETE FROM oauth_states")


class Postgres(Repository):
    """The same queries on a Postgres server, for a hosted CHROIA that runs as several short-lived processes."""
    _FOR_UPDATE = " FOR UPDATE"

    def __init__(self, url: str):
        from psycopg import ClientCursor
        from psycopg.rows import dict_row
        from psycopg_pool import ConnectionPool

        # The check replaces connections the server dropped while idle. Client-side binding suits a transaction pooler.
        self._pool = ConnectionPool(url, min_size=0, max_size=4, timeout=15, open=True, check=ConnectionPool.check_connection,
                                    kwargs={"cursor_factory": ClientCursor, "row_factory": dict_row, "prepare_threshold": None})
        schema = SCHEMA
        for old, new in [("seq INTEGER PRIMARY KEY AUTOINCREMENT", "seq BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY"),
                         ("BLOB", "BYTEA"), ("REAL", "DOUBLE PRECISION"),
                         ("DEFAULT '{}');", "DEFAULT '{}', seen_at TIMESTAMPTZ NOT NULL DEFAULT now());"),
                         ("collections (\n", "collections (\n  rowid BIGINT GENERATED ALWAYS AS IDENTITY,\n")]:
            schema = schema.replace(old, new)
        with self._tx() as execute:
            execute("SELECT pg_advisory_xact_lock(2408761)")  # two processes may start at once
            execute(schema)
            execute("DELETE FROM sessions WHERE seen_at < ?", (datetime.now(timezone.utc) - timedelta(days=UNUSED_DAYS),))

    def close(self) -> None:
        self._pool.close()

    @contextmanager
    def _tx(self):
        def execute(sql: str, args=()):
            # Postgres text cannot hold NUL
            return db.execute(sql.replace("?", "%s"), [a.replace("\0", "") if isinstance(a, str) else a for a in args])

        with self._pool.connection() as db:
            yield execute

    def touch_session(self, sid: str) -> None:
        self._run("UPDATE sessions SET seen_at = now() WHERE id = ? AND seen_at < now() - interval '1 day'", sid)
