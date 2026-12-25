#!/bin/bash

# Start and Rebuild download newer proxy images before they create the containers. Start brings
# mkcert up on its own, so a failed mkcert build does not keep Nginx down.
# SC2329: the stubs are called by the code under test.
# shellcheck disable=SC2329

unit_source "system/nginx/nginx_docker.sh"

# np_run <command>: the compose calls in order. NP_PULL and NP_MKCERT are the
# exit codes of the pull and of starting mkcert.
np_run() (
	NGINX_EXISTS=0 OSTYPE=darwin DIR_NGINX="$UNIT_TMP"
	docker_nginx_env() { :; }
	docker_nginx_container() { :; }
	docker_nginx_ensure_webui() { :; }
	docker_compose_runner() {
		echo "COMPOSE $1"
		[[ "$1" != "up -d mkcert" ]] || return "${NP_MKCERT:-0}"
		[[ "$1" != pull* ]] || return "${NP_PULL:-0}"
	}
	"$1" 2>&1 | grep -E '^COMPOSE|Nginx started' | tr '\n' ','
)
np_start="COMPOSE pull --quiet nginx dozzle,COMPOSE up -d nginx dozzle,COMPOSE up -d mkcert,"
np_rebuild="COMPOSE pull --quiet nginx dozzle,COMPOSE up -d --force-recreate --no-deps --build nginx mkcert dozzle,"
assert_contains "$(np_run docker_nginx_start)" "$np_start" "start pulls first, then nginx before mkcert"
assert_contains "$(NP_PULL=1 np_run docker_nginx_start)" "$np_start" "start goes on when offline"
assert_contains "$(NP_MKCERT=1 np_run docker_nginx_start)" "Nginx started" "start goes on when mkcert can not be built"
assert_eq "$np_rebuild" "$(np_run docker_nginx_rebuild)" "rebuild pulls first"
assert_eq "$np_rebuild" "$(NP_PULL=1 np_run docker_nginx_rebuild)" "rebuild goes on when offline"

unset -f np_run
unset np_start np_rebuild
