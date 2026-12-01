"""Test setup: rebuilds both databases with fresh demo data once per run,
so the tests are deterministic. Set TG_SKIP_RESET=1 to reuse current data."""
import os
import subprocess
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[2]

# Tests drive the engine/simulator explicitly; don't start the background loops.
os.environ.setdefault("TG_RUN_ENGINE", "false")
os.environ.setdefault("TG_RUN_SIMULATOR", "false")


@pytest.fixture(scope="session", autouse=True)
def fresh_database():
    if not os.getenv("TG_SKIP_RESET"):
        subprocess.run([str(ROOT / "scripts" / "reset_all.sh")], check=True, capture_output=True)


@pytest.fixture(scope="session")
def client(fresh_database):
    from app.main import app
    with TestClient(app) as c:
        yield c


def _login(client, email):
    r = client.post("/api/auth/login", json={"email": email, "password": "Trail@123"})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


@pytest.fixture(scope="session")
def admin(client):
    return _login(client, "admin@trailguard.test")


@pytest.fixture(scope="session")
def trekker(client):
    return _login(client, "trekker@trailguard.test")


@pytest.fixture(scope="session")
def guide(client):
    return _login(client, "guide@trailguard.test")


@pytest.fixture(scope="session")
def login(client):
    return lambda email: _login(client, email)
