"""DB Lab: every showcase query runs, and the read-only role really is read-only."""


def test_catalogue_runs(client, admin):
    queries = client.get("/api/lab/queries", headers=admin).json()
    assert len(queries) >= 20
    for q in queries:
        r = client.post(f"/api/lab/queries/{q['id']}/run", headers=admin).json()
        if q["id"] == "permission-denied":
            assert not r["ok"] and r["sqlstate"] == "42501"
        else:
            assert r["ok"], (q["id"], r)


def test_explain_shows_partition_pruning(client, admin):
    r = client.post("/api/lab/queries/partition-pruning/run?explain=true", headers=admin).json()
    scanned = {n["relation"] for n in r["plan"]["nodes"] if n["relation"]}
    assert scanned == {"checkins_2026_10"}


def test_playground_is_read_only(client, admin, trekker):
    assert client.post("/api/lab/sql", json={"sql": "SELECT 1"}, headers=trekker).status_code == 403
    ok = client.post("/api/lab/sql", json={"sql": "SELECT count(*) AS n FROM treks"}, headers=admin).json()
    assert ok["ok"] and ok["rows"][0]["n"] == 7
    write = client.post("/api/lab/sql", json={"sql": "UPDATE treks SET name = 'x'"}, headers=admin).json()
    assert not write["ok"]
    two = client.post("/api/lab/sql", json={"sql": "SELECT 1; SELECT 2"}, headers=admin)
    assert two.status_code == 422
