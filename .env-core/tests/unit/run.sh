#!/usr/bin/env bash

# Fast unit tests for pure shell helpers (no Docker).
# run.sh [NAME...]: only test_NAME.sh, for example: run.sh windows hostname

set -uo pipefail

UNIT_DIR="$(cd "$(dirname "$0")" && pwd)"

# shellcheck disable=SC1091
source "$UNIT_DIR/bootstrap.sh"
# shellcheck disable=SC1091
source "$UNIT_DIR/assert.sh"

echo "docker-env unit tests"

# Keep a copy of stderr for unit_summary's "command not found" check.
exec 2> >(tee -a "$UNIT_STDERR" >&2)

files=("$UNIT_DIR"/test_*.sh)
if [[ $# -gt 0 ]]; then
	files=()
	for name in "$@"; do
		files+=("$UNIT_DIR/test_${name}.sh")
	done
fi

for file in "${files[@]}"; do
	if [[ ! -f "$file" ]]; then
		unit_fail "no such test: $(basename "$file")"
		continue
	fi
	echo "==> $(basename "$file")"
	set +o errexit
	# shellcheck disable=SC1090
	source "$file" || true
done

unit_summary
