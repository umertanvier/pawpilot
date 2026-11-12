#!/usr/bin/env bash
# Starts a throwaway database, runs the web E2E suite against the production build, cleans up.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
DIR="$(mktemp -d)"
trap 'bash "$HERE/../../../supabase/tests/local-db.sh" stop "$DIR"' EXIT
export DATABASE_URL="$(bash "$HERE/../../../supabase/tests/local-db.sh" start "$DIR" 54332)"
cd "$HERE/.." && pnpm exec playwright test "$@"
