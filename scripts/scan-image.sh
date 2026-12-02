#!/usr/bin/env bash
# Fails on a fixable CRITICAL vulnerability (unfixed ones would block every build until upstream ships); a fixable HIGH only warns. CI runs it before any push.
# The image must be in the local Docker daemon: locally, `docker build -t stella:local .` then `scripts/scan-image.sh stella:local`.
set -euo pipefail

# Pinned by digest: a scanner that can be swapped under its tag is no gate.
readonly TRIVY_IMAGE='aquasec/trivy:0.76.2@sha256:8f6bb947dbc528902e11f2f5be52f7b519f6a39d5d148f41166f2040499768fb'
readonly GATE_SEVERITY='CRITICAL'
readonly WARN_SEVERITY='HIGH'

if [[ $# -ne 1 ]]; then
	echo "usage: $0 <image-ref>" >&2
	exit 2
fi
readonly image="$1"

# The vulnerability database is cached between runs on the same machine.
readonly cache_dir="${XDG_CACHE_HOME:-$HOME/.cache}/trivy"
mkdir -p "$cache_dir"

scan() {
	docker run --rm \
		-v /var/run/docker.sock:/var/run/docker.sock:ro \
		-v "$cache_dir:/root/.cache/trivy" \
		"$TRIVY_IMAGE" image \
		--scanners vuln \
		--severity "$1" \
		--ignore-unfixed \
		--exit-code 1 \
		--no-progress \
		"$image"
}

if ! scan "$WARN_SEVERITY"; then
	echo "::warning::$image carries a fixable $WARN_SEVERITY vulnerability; see the scan output"
fi
scan "$GATE_SEVERITY"
