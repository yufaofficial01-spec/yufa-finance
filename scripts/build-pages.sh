#!/usr/bin/env bash
set -euo pipefail

# Build the Pages fallback with the same-origin browser libraries and Worker proxy.
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"
rm -rf dist
mkdir -p dist/vendor
cp index.html YUFA_Finance.html calendar.js manifest.webmanifest service-worker.js _headers dist/
cp -R brand cloud icons storage dist/
cp worker.js dist/_worker.js

DEPS_DIR="${TMPDIR:-/tmp}/yufa-finance-pages-deps"
rm -rf "$DEPS_DIR"
mkdir -p "$DEPS_DIR"
npm install --prefix "$DEPS_DIR" --no-save --no-package-lock --ignore-scripts --no-audit --no-fund @supabase/supabase-js@2.119.2 chart.js@4.4.4
cp "$DEPS_DIR/node_modules/@supabase/supabase-js/dist/umd/supabase.js" dist/vendor/supabase.js
cp "$DEPS_DIR/node_modules/chart.js/dist/chart.umd.js" dist/vendor/chart.umd.js
curl --fail --silent --show-error --location https://cdn.tailwindcss.com/3.4.17 -o dist/vendor/tailwind.js

# Embed the exact source commit in the deployed Pages bundle so CI can
# distinguish a completed deployment from a stale but healthy previous release.
BUILD_COMMIT="$(git rev-parse HEAD)"
printf '%s\n' "{\"commit\":\"$BUILD_COMMIT\"}" > dist/build-info.json

test -s dist/index.html
test -s dist/build-info.json
test -s dist/_worker.js
test -s dist/vendor/supabase.js
test -s dist/vendor/chart.umd.js
test -s dist/vendor/tailwind.js
test -s dist/cloud/supabase-config.js
echo "YUFA Finance Pages fallback bundle is ready."
