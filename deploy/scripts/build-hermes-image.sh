#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
image="${OPEN_DESIGN_HERMES_IMAGE:-open-design-hermes:local}"
heap="${BUILD_HEAP_MB:-3584}"

cd "$root"
CI=true corepack pnpm install --frozen-lockfile
NODE_OPTIONS="--max-old-space-size=${heap}" corepack pnpm --filter @open-design/daemon build
(cd apps/web && NEXT_TELEMETRY_DISABLED=1 NODE_OPTIONS="--max-old-space-size=${heap}" corepack pnpm exec next build)

stage="$(mktemp -d)"
trap 'rm -rf "$stage"' EXIT
cp -a apps/daemon/dist "$stage/daemon-dist"
cp -a apps/web/out "$stage/web-out"
cp deploy/Dockerfile.hermes "$stage/Dockerfile"
docker build -t "$image" "$stage"
echo "built $image"
