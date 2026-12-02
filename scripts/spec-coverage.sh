#!/usr/bin/env bash
# Lists the docs/dev/features subsections no e2e header cites and not marked unit (docs/dev/08 §8.4); report only, it never fails a build.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ $# -gt 0 ]; then
	echo "spec-coverage.sh takes no arguments, got: $*" >&2
	exit 2
fi
exec bun scripts/spec-coverage.ts
