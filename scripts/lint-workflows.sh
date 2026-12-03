#!/usr/bin/env bash
# Lints .github/workflows with actionlint (syntax, shell) and zizmor (security); CI and `bun run lint:workflows` run it.
set -euo pipefail

# Pinned by digest: a linter that can be swapped under its tag is no gate.
readonly ACTIONLINT_IMAGE='rhysd/actionlint:1.7.12@sha256:b1934ee5f1c509618f2508e6eb47ee0d3520686341fec936f3b79331f9315667'
readonly ZIZMOR_IMAGE='ghcr.io/zizmorcore/zizmor:1.33.1@sha256:ecd3ffe6158de1322e05a044ed43749bee12b1dccb7e1a7859bc6ac4b2a1c516'

cd "$(dirname "$0")/.."
docker run --rm -v "$PWD:/repo:ro" -w /repo "$ACTIONLINT_IMAGE" -color
# Offline: the online audits need a token and only check refs against GitHub.
docker run --rm -v "$PWD:/repo:ro" -w /repo "$ZIZMOR_IMAGE" --offline --min-severity medium .github
