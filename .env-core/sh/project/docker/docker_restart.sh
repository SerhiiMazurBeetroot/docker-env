#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# Is a new container still copying WordPress from its image into /var/www/html? The official
# image does that in its entrypoint, before the web server becomes process 1. Other images
# have no /usr/src/wordpress.
docker_wp_is_copying() {
	# shellcheck disable=SC2016
	docker exec "$DOCKER_CONTAINER_APP" sh -c \
		'test -d /usr/src/wordpress && tr "\0" " " </proc/1/cmdline | grep -q docker-entrypoint' </dev/null >/dev/null 2>&1
}

# Stopped during the copy, the container keeps half a WordPress: the image does not copy the
# rest at the next start. docker_wait_wp_copied [checks, one every 2 seconds]
docker_wait_wp_copied() {
	local attempts="${1:-120}" i

	docker_wp_is_copying || return 0
	ECHO_YELLOW "Waiting until WordPress is copied into ${DOCKER_CONTAINER_APP}..."
	for ((i = 0; i < attempts; i++)); do
		sleep 2
		docker_wp_is_copying || return 0
	done
	ECHO_ERROR "WordPress is still being copied into ${DOCKER_CONTAINER_APP}, so it was not restarted. Try again later, or Rebuild the site."
	return 1
}

# Also the last step of a rebuild.
docker_restart() {
	docker_require_project_context "======= RESTART project ========" || return 1

	if container_is_running; then
		docker_wait_wp_copied || return 1
		[[ -f "${PROJECT_DOCKER_DIR}/docker-compose.yml" ]] && docker_compose_runner "restart"
		docker_nginx_restart || return
		site_hooks_run post-start || true
	else
		ECHO_ERROR "Docker container doesn't exist [docker_restart] [${PROJECT_ROOT_DIR:-}]"
		return 1
	fi
}
