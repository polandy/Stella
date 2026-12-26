#!/usr/bin/env bash
# Checks the PR's title, body, trailers, screenshots, decisions and test-first order (docs/dev/08 §8.10); without a PR it judges the branch's commits.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ $# -gt 1 ]; then
	echo "usage: pr-check.sh [<pr-number>]" >&2
	exit 2
fi
exec bun scripts/pr-check.ts "$@"
