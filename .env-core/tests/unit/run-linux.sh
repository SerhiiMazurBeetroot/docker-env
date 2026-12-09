#!/usr/bin/env bash

# The shell unit tests on Linux (GNU stat, date, sed, find), the way the Web UI
# container runs the CLI. run.sh covers macOS (BSD tools, bash 3.2); both must pass.
#
# Uses the Web UI image (it has bash 5, jq, git and the GNU tools), in a throwaway
# container: the project is mounted read-only, with no network and no Docker socket,
# so the tests can not change your sites or data.

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
IMAGE="${DOCKER_ENV_TEST_IMAGE:-docker-env-webui}"

if ! command -v docker >/dev/null 2>&1; then
	echo "Docker is not installed or not on PATH." >&2
	exit 1
fi
if ! docker image inspect "$IMAGE" >/dev/null 2>&1; then
	echo "The image ${IMAGE} is not built yet. Start the Web UI once (Web UI menu → Start), or set DOCKER_ENV_TEST_IMAGE." >&2
	exit 1
fi

# /work, not the host path: Docker Desktop and OrbStack do not show a plain
# `docker run` mount at a /Users/... path. The tests work out paths from their own place.
exec docker run --rm --network none \
	-v "${ROOT}:/work:ro" \
	-e TMPDIR=/tmp \
	--entrypoint bash \
	"$IMAGE" -c 'cd /work && echo "bash ${BASH_VERSION} · $(stat --version | head -1)" && ./.env-core/tests/unit/run.sh'
