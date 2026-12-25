#!/bin/bash

# Start and Rebuild download newer proxy images before they create the containers.
# SC2329: the stubs are called by the code under test.
# shellcheck disable=SC2329

unit_source "system/nginx/nginx_docker.sh"

# np_run <command>: the compose calls in order. NP_PULL is the exit code of the pull.
np_run() (
	NGINX_EXISTS=0 OSTYPE=darwin DIR_NGINX="$UNIT_TMP"
	docker_nginx_env() { :; }
	docker_nginx_container() { :; }
	docker_nginx_ensure_webui() { :; }
	docker_compose_runner() {
		echo "COMPOSE ${1%% *}"
		[[ "$1" != pull* ]] || return "${NP_PULL:-0}"
	}
	"$1" 2>&1 | grep '^COMPOSE' | tr '\n' ','
)
for np_action in docker_nginx_start docker_nginx_rebuild; do
	assert_eq "COMPOSE pull,COMPOSE up," "$(np_run "$np_action")" "$np_action pulls first"
	assert_eq "COMPOSE pull,COMPOSE up," "$(NP_PULL=1 np_run "$np_action")" "$np_action goes on when offline"
done

unset -f np_run
unset np_action
