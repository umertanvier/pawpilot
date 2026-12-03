#!/usr/bin/env bash
# End-to-end tests for the website:
#   1. throwaway Postgres with all migrations,
#   2. a Supabase Auth/Storage test double (e2e/mock-supabase.mjs) and an OpenAI test
#      double (e2e/mock-openai.mjs),
#   3. a production build pointed at them,
#   4. Playwright on desktop and phone-size browsers.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$HERE/../../.."
DIR="$(mktemp -d)"
MOCK_PID=""
AI_PID=""
NOTIFY_PID=""
cleanup() {
  [ -n "$MOCK_PID" ] && kill "$MOCK_PID" 2>/dev/null || true
  [ -n "$NOTIFY_PID" ] && kill "$NOTIFY_PID" 2>/dev/null || true
  [ -n "$AI_PID" ] && kill "$AI_PID" 2>/dev/null || true
  bash "$ROOT/supabase/tests/local-db.sh" stop "$DIR"
}
trap cleanup EXIT

export DATABASE_URL="$(bash "$ROOT/supabase/tests/local-db.sh" start "$DIR" 54332)"
export MOCK_SUPABASE_PORT=54399
export NEXT_PUBLIC_SUPABASE_URL="http://127.0.0.1:$MOCK_SUPABASE_PORT"
export NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="e2e-publishable-key"
export SUPABASE_SECRET_KEY="e2e-secret-key"
export RATE_LIMIT_MULTIPLIER=50
export E2E_MOCK_URL="$NEXT_PUBLIC_SUPABASE_URL"
# AI: a local OpenAI test double (e2e/mock-openai.mjs) — no real AI service is called.
export MOCK_OPENAI_PORT=54398
export OPENAI_API_KEY="e2e-openai-key"
export OPENAI_BASE_URL="http://127.0.0.1:$MOCK_OPENAI_PORT/v1"
# Notifications: local stand-ins for Expo push and Resend (e2e/mock-notify.mjs); the scheduler is
# triggered by the tests with this throwaway secret.
export MOCK_NOTIFY_PORT=54397
export E2E_NOTIFY_URL="http://127.0.0.1:$MOCK_NOTIFY_PORT"
export EXPO_PUSH_URL="$E2E_NOTIFY_URL/--/api/v2/push"
export RESEND_BASE_URL="$E2E_NOTIFY_URL"
export RESEND_API_KEY="re_e2e_key"
export EMAIL_FROM="PawPilot <reminders@example.com>"
export CRON_SECRET="e2e-cron-secret"
# Subscriptions: webhooks only (no RevenueCat keys, so no real store or checkout is contacted).
export REVENUECAT_WEBHOOK_AUTH="e2e-webhook-secret-123"

cd "$HERE/.."
node e2e/mock-supabase.mjs > "$DIR/mock.log" 2>&1 &
MOCK_PID=$!
node e2e/mock-openai.mjs > "$DIR/mock-openai.log" 2>&1 &
AI_PID=$!
node e2e/mock-notify.mjs > "$DIR/mock-notify.log" 2>&1 &
NOTIFY_PID=$!
if [ "${E2E_SKIP_BUILD:-0}" != "1" ]; then
  NEXT_TELEMETRY_DISABLED=1 pnpm exec next build > "$DIR/build.log" 2>&1 || { tail -40 "$DIR/build.log"; exit 1; }
fi
pnpm exec playwright test "$@"
