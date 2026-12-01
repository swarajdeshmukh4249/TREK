"""Database access.

PostgreSQL: a connection pool logged in as the least-privileged `trailguard_app`
role. Every request runs in one transaction that first sets `app.user_id` and
`app.role`; the row-level-security policies read those settings, so the
database itself decides which rows a user can see.

MongoDB: one shared client (thread-safe, has its own pool).
"""
from collections.abc import Iterator
from contextlib import contextmanager

from psycopg import Connection
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool
from pymongo import MongoClient
from pymongo.database import Database

from .config import get_settings

_settings = get_settings()

pool = ConnectionPool(_settings.pg_dsn, min_size=2, max_size=15, open=False,
                      kwargs={"row_factory": dict_row})
_mongo = MongoClient(_settings.mongo_uri, tz_aware=True)


def mongo() -> Database:
    return _mongo[_settings.mongo_db]


@contextmanager
def tx(user_id: int | None = None, role: str = "anonymous") -> Iterator[Connection]:
    """One transaction with the RLS context set. Commits on success, rolls back on error."""
    with pool.connection() as conn:
        conn.execute("SELECT set_config('app.user_id', %s, true), set_config('app.role', %s, true)",
                     (str(user_id) if user_id else "", role))
        yield conn


def system_tx():
    """Transaction for background jobs and public aggregate numbers."""
    return tx(None, "system")
