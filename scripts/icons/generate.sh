#!/usr/bin/env bash
# Regenerates the app icons (docs/dev/02 §2.18) from src/lib/pwa/icon-art.ts into static/icons/, rasterised in the pinned Playwright image; the PNGs are committed so no build needs a container.
set -euo pipefail
cd "$(dirname "$0")/../.."

# Must match the @playwright/test version in package.json.
IMAGE="mcr.microsoft.com/playwright:v1.65.1-noble"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

echo "▶ Drawing the SVG sources…"
ICON_WORK_DIR="$WORK" ICON_OUT_DIR="$PWD/static/icons" bun scripts/icons/plan.ts > "$WORK/plan.json"
# The plan is written in host paths; rewrite them to the mounts the container sees.
sed -i -e "s|$WORK|/scratch|g" -e "s|$PWD|/work|g" "$WORK/plan.json"

echo "▶ Rasterising in $IMAGE…"
# Run as the invoking user, or the PNGs land in the working tree owned by root.
docker run --rm \
  --user "$(id -u):$(id -g)" \
  -v "$PWD:/work" -v "$WORK:/scratch" -w /work \
  -e HOME=/tmp \
  "$IMAGE" node scripts/icons/render.mjs /scratch/plan.json

echo "▶ Done — commit the result in static/icons/"
