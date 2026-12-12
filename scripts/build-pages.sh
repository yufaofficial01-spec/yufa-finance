#!/usr/bin/env bash
set -euo pipefail

# Build the Pages fallback with the same-origin browser libraries and Worker proxy.
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"
rm -rf dist
mkdir -p dist/vendor
cp index.html calendar.js currency-core.js timezone-core.js internationalization.js investment-transaction-ledger.js manifest.webmanifest service-worker.js _headers dist/
cp -R brand cloud icons storage dist/
cp vendor/purify.min.js dist/vendor/purify.min.js
cp worker.js dist/_worker.js
cp agenda-clock.mjs dist/agenda-clock.mjs

# Pages is a separate production origin from the primary Workers deployment.
# The public VAPID key is stored in the browser config source; it is public by design.
# A build-time override is accepted for controlled release verification.
YUFA_VAPID_PUBLIC_KEY="${YUFA_VAPID_PUBLIC_KEY:-}"
YUFA_SUPABASE_PUBLISHABLE_KEY="${YUFA_SUPABASE_PUBLISHABLE_KEY:-}"
YUFA_VAPID_PUBLIC_KEY="$YUFA_VAPID_PUBLIC_KEY" YUFA_SUPABASE_PUBLISHABLE_KEY="$YUFA_SUPABASE_PUBLISHABLE_KEY" node <<'NODE'
const fs = require('node:fs');
const path = 'dist/cloud/supabase-config.js';
const source = fs.readFileSync(path, 'utf8');
const assignment = /pushVapidPublicKey:\s*(['"])([^'"]*)\1/g;
const matches = [...source.matchAll(assignment)];
if (matches.length !== 1) {
  throw new Error('Expected exactly one pushVapidPublicKey assignment in the Pages config.');
}
const vapidKey = process.env.YUFA_VAPID_PUBLIC_KEY || matches[0][2];
if (!/^[A-Za-z0-9_-]{80,100}$/.test(vapidKey)) {
  throw new Error('Pages production config has no valid public VAPID key; refusing to publish a disabled Push feature.');
}
const decoded = Buffer.from(vapidKey.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - vapidKey.length % 4) % 4), 'base64');
if (decoded.length !== 65 || decoded[0] !== 4) {
  throw new Error('YUFA_VAPID_PUBLIC_KEY must decode to a valid uncompressed P-256 public key.');
}
const publishableAssignment = /publishableKey:\\s*(['"])([^'"]*)\\1/g;
const publishableMatches = [...source.matchAll(publishableAssignment)];
if (publishableMatches.length !== 1) throw new Error('Expected exactly one publishableKey assignment.');
const publishableKey = process.env.YUFA_SUPABASE_PUBLISHABLE_KEY || publishableMatches[0][2];
if (!/^sb_publishable_[A-Za-z0-9_-]{20,}$/.test(publishableKey)) {
  throw new Error('Pages config has no valid Supabase publishable key for this deployment environment.');
}
const updated = source
  .replace(assignment, 'pushVapidPublicKey: ' + JSON.stringify(vapidKey))
  .replace(publishableAssignment, 'publishableKey: ' + JSON.stringify(publishableKey));
fs.writeFileSync(path, updated);
const verified = fs.readFileSync(path, 'utf8');
if (!/pushVapidPublicKey:\\s*"([A-Za-z0-9_-]{80,100})"/.test(verified) ||
    !/publishableKey:\\s*"sb_publishable_[A-Za-z0-9_-]{20,}"/.test(verified)) {
  throw new Error('Pages public-key configuration validation failed.');
}
NODE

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
test -s dist/currency-core.js
test -s dist/timezone-core.js
test -s dist/internationalization.js
test -s dist/build-info.json
test -s dist/_worker.js
test -s dist/agenda-clock.mjs
test -s dist/vendor/supabase.js
test -s dist/vendor/purify.min.js
test -s dist/vendor/chart.umd.js
test -s dist/vendor/tailwind.js
test -s dist/cloud/supabase-config.js
echo "YUFA Finance Pages fallback bundle is ready."
