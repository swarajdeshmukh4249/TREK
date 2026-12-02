#!/usr/bin/env bash
# Rebuilds both databases from scratch and loads the demo data.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
"$ROOT/scripts/setup_db.sh" --reset
for f in 01_collections 02_indexes; do mongosh --quiet "$ROOT/database/mongo/$f.js"; done
"$ROOT/backend/.venv/bin/python" "$ROOT/backend/scripts/seed.py"
