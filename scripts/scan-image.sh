#!/usr/bin/env bash
# Fails on a fixable CRITICAL vulnerability (unfixed ones would block every build until upstream ships); a fixable HIGH only warns. CI runs it before any push.
# The image must be in the local Docker daemon: locally, `docker build -t stella:local .` then `scripts/scan-image.sh stella:local`.
set -euo pipefail

# Pinned by digest, the same index on both registries: a scanner that can be swapped under its tag is no gate.
readonly TRIVY_VERSION='0.76.2'
readonly TRIVY_DIGEST='sha256:8f6bb947dbc528902e11f2f5be52f7b519f6a39d5d148f41166f2040499768fb'
readonly TRIVY_SOURCES=("ghcr.io/aquasecurity/trivy:$TRIVY_VERSION@$TRIVY_DIGEST" "aquasec/trivy:$TRIVY_VERSION@$TRIVY_DIGEST")
readonly GATE_SEVERITY='CRITICAL'
readonly WARN_SEVERITY='HIGH'
# The scan's own code for findings: not Docker's 125 to 127, not the scanner's error 1.
readonly FINDINGS_EXIT=10

if [[ $# -ne 1 ]]; then
	echo "usage: $0 <image-ref>" >&2
	exit 2
fi
readonly image="$1"

# The vulnerability database is cached between runs on the same machine.
readonly cache_dir="${XDG_CACHE_HOME:-$HOME/.cache}/trivy"
mkdir -p "$cache_dir"

scanner=''
for source in "${TRIVY_SOURCES[@]}"; do
	if docker pull --quiet "$source" >/dev/null; then
		scanner="$source"
		break
	fi
	echo "scanner not fetched from ${source%%/*}" >&2
done
if [[ -z "$scanner" ]]; then
	echo "::error::the vulnerability scanner could not be fetched from any registry; nothing was scanned" >&2
	exit 1
fi

scan() {
	docker run --rm \
		-v /var/run/docker.sock:/var/run/docker.sock:ro \
		-v "$cache_dir:/root/.cache/trivy" \
		"$scanner" image \
		--scanners vuln \
		--severity "$1" \
		--ignore-unfixed \
		--exit-code "$FINDINGS_EXIT" \
		--no-progress \
		"$image"
}

status=0
scan "$WARN_SEVERITY" || status=$?
if [[ $status -eq $FINDINGS_EXIT ]]; then
	echo "::warning::$image carries a fixable $WARN_SEVERITY vulnerability; see the scan output"
elif [[ $status -ne 0 ]]; then
	echo "::error::the $WARN_SEVERITY scan failed with exit code $status; this is no finding" >&2
	exit "$status"
fi
scan "$GATE_SEVERITY"
