#!/usr/bin/env bash
# Rebuilds both databases from scratch and loads the demo data.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
"$ROOT/scripts/setup_db.sh" --reset
mongosh --quiet "$ROOT/database/mongo/init.js"
"$ROOT/backend/.venv/bin/python" "$ROOT/backend/scripts/seed.py"
