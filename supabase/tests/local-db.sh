#!/usr/bin/env bash
# Start/stop a throwaway local PostgreSQL with the Supabase test shim + all migrations applied.
# Usage: local-db.sh start <dir> <port>   → prints a postgres:// URL
#        local-db.sh stop  <dir>
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
CMD="$1"; DATA="$2"; PORT="${3:-54330}"
RUN_AS=""
if [ "$(id -u)" = "0" ]; then id postgres >/dev/null 2>&1 || useradd -m postgres; RUN_AS="runuser -u postgres --"; fi

if [ "$CMD" = "stop" ]; then
  $RUN_AS "$PGBIN/pg_ctl" -D "$DATA" -m immediate stop >/dev/null 2>&1 || true
  rm -rf "$DATA"
  exit 0
fi

mkdir -p "$DATA"
[ -n "$RUN_AS" ] && chown -R postgres "$DATA"
$RUN_AS "$PGBIN/initdb" -D "$DATA" -U postgres -A trust >/dev/null
$RUN_AS "$PGBIN/pg_ctl" -D "$DATA" -o "-p $PORT -k $DATA -c listen_addresses=127.0.0.1" -l "$DATA/pg.log" -w start >/dev/null
export PGHOST=127.0.0.1 PGPORT="$PORT" PGUSER=postgres
createdb pawpilot_test
PSQL="psql -X -q -v ON_ERROR_STOP=1 -d pawpilot_test"
$PSQL -f "$ROOT/supabase/tests/shim/supabase_shim.sql" >/dev/null
for f in "$ROOT"/supabase/migrations/*.sql; do $PSQL -f "$f" >/dev/null; done
echo "postgres://postgres@127.0.0.1:$PORT/pawpilot_test"
