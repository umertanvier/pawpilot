#!/usr/bin/env bash
# Builds the phone app for the browser and runs e2e/mobile-web.spec.ts against it (phone size).
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="$(mktemp -d)"
trap 'rm -rf "$OUT"' EXIT
( cd "$HERE/../../mobile" && \
  EXPO_PUBLIC_SUPABASE_URL=http://localhost:9300/sb \
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=e2e-publishable-key \
  EXPO_PUBLIC_API_BASE_URL=http://localhost:9300 \
  npx expo export --platform web --output-dir "$OUT" > /dev/null )
MOBILE_WEB_DIR="$OUT" bash "$HERE/run.sh" e2e/mobile-web.spec.ts --project=mobile "$@"
