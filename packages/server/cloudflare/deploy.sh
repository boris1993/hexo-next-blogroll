#!/bin/sh
set -eu

cd "$(dirname "$0")/.."
pnpm db:migrate --deploy
exec pnpm exec wrangler deploy --config cloudflare/wrangler.jsonc
