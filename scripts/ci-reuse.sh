#!/usr/bin/env bash
# Exit 0: the commit's tree already has a green full set as its pull request head or on fanin/train (docs/dev/08 §8.9); 1: full run.
set -euo pipefail
cd "$(dirname "$0")/.."
exec bun scripts/ci-reuse.ts "$@"
