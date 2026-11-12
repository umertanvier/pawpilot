#!/usr/bin/env bash
# Runs all database tests on a throwaway local PostgreSQL (no Docker needed).
# Plain English: makes a temporary empty database, applies a tiny Supabase stand-in,
# applies every migration in order, then runs the pgTAP security tests.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
PORT="${PGPORT_TEST:-54329}"
DATA="$(mktemp -d)"
LOG="$DATA/pg.log"
cleanup() { "$PGBIN/pg_ctl" -D "$DATA" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$DATA"; }
trap cleanup EXIT

RUN_AS=""
if [ "$(id -u)" = "0" ]; then
  id postgres >/dev/null 2>&1 || useradd -m postgres
  chown -R postgres "$DATA"; RUN_AS="runuser -u postgres --"
fi

$RUN_AS "$PGBIN/initdb" -D "$DATA" -U postgres -A trust >/dev/null
$RUN_AS "$PGBIN/pg_ctl" -D "$DATA" -o "-p $PORT -k $DATA -c listen_addresses=''" -l "$LOG" -w start >/dev/null
export PGHOST="$DATA" PGPORT="$PORT" PGUSER=postgres
createdb pawpilot_test
export PGDATABASE=pawpilot_test
PSQL="psql -X -q -v ON_ERROR_STOP=1"

$PSQL -c "create extension pgtap;" 
$PSQL -f "$ROOT/supabase/tests/shim/supabase_shim.sql"
for f in "$ROOT"/supabase/migrations/*.sql; do
  echo "→ applying $(basename "$f")"
  $PSQL -f "$f"
done
echo "→ running tests"
cd "$ROOT/supabase/tests"
pg_prove --ext .sql -r database
