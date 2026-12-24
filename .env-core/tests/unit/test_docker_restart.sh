#!/bin/bash

# A restart waits until a new container has copied WordPress from its image.
# In a subshell: the stubs must not reach the tests after this one.
# SC2329: the stubs are called by the code under test.
# shellcheck disable=SC2329

unit_source "project/docker/docker_restart.sh"

RESTART_DIR="$UNIT_TMP/restart"
mkdir -p "$RESTART_DIR"
: >"$RESTART_DIR/docker-compose.yml"

# restart_calls <checks that still find the copy running>: what docker_restart did, in order
restart_calls() (
	left="$RESTART_DIR/left"
	calls="$RESTART_DIR/calls"
	echo "$1" >"$left"
	: >"$calls"
	PROJECT_DOCKER_DIR="$RESTART_DIR"
	DOCKER_CONTAINER_APP="blog-wordpress"
	docker_require_project_context() { return 0; }
	container_is_running() { return 0; }
	docker_compose_runner() { echo "$1" >>"$calls"; }
	docker_nginx_restart() { echo nginx >>"$calls"; }
	site_hooks_run() { echo "$1" >>"$calls"; return 1; }
	sleep() { echo wait >>"$calls"; }
	docker() {
		local n
		[[ "$1 $2" == "exec blog-wordpress" ]] || { echo "docker $*" >>"$calls"; return 1; }
		n=$(cat "$left")
		((n > 0)) || return 1
		echo $((n - 1)) >"$left"
	}
	docker_restart >/dev/null 2>&1
	echo "exit $?" >>"$calls"
	tr '\n' ' ' <"$calls" | sed 's/ $//'
)

assert_eq "restart nginx post-start exit 0" "$(restart_calls 0)" "nothing is copied: restarts at once"
assert_eq "wait wait restart nginx post-start exit 0" "$(restart_calls 2)" "waits for the copy, then restarts"
assert_eq "exit 1" "$(restart_calls 1000 | sed 's/wait //g')" "a copy that never ends is not cut off"
