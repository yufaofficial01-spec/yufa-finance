#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [ ! -s dist/index.html ]; then
  echo "Pages asset bundle is missing; run scripts/build-pages.sh first." >&2
  exit 1
fi

rm -rf dist-worker
mkdir -p dist-worker
cp -R dist/. dist-worker/
# Pages consumes _worker.js as its runtime entrypoint. A standalone Worker
# serves the same application through the ASSETS binding, so do not upload it
# again as a static asset.
rm -f dist-worker/_worker.js

test -s dist-worker/index.html
test ! -e dist-worker/_worker.js
test -s dist-worker/cloud/supabase-config.js
echo "YUFA Finance standalone Worker asset bundle is ready."
