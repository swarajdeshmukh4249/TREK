#!/usr/bin/env bash
# Creates (or recreates with --reset) the `trailguard` PostgreSQL database
# and applies every SQL file in database/postgres/ in name order.
set -euo pipefail

DB_NAME="${TG_DB_NAME:-trailguard}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SQL_DIR="$ROOT/database/postgres"

if [[ "${1:-}" == "--reset" ]]; then
  echo "Dropping database $DB_NAME ..."
  dropdb --if-exists --force "$DB_NAME"   # --force closes open connections (e.g. a running API)
fi

if ! psql -lqt | cut -d'|' -f1 | grep -qw "$DB_NAME"; then
  echo "Creating database $DB_NAME ..."
  createdb "$DB_NAME"
fi

for f in "$SQL_DIR"/[0-9][0-9]_*.sql; do
  echo "Applying $(basename "$f") ..."
  psql -q -v ON_ERROR_STOP=1 -d "$DB_NAME" -f "$f"
done

echo "PostgreSQL schema ready in database '$DB_NAME'."
