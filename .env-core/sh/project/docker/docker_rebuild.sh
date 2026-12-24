#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

docker_rebuild() {
	docker_require_project_context "======= REBUILD project ========" || return 1

	if [[ ! -f "${PROJECT_DOCKER_DIR}/docker-compose.yml" ]]; then
		ECHO_ERROR "docker-compose.yml not found: ${PROJECT_DOCKER_DIR}"
		return 1
	fi

	# -V gives the containers new unnamed volumes, so the image's new files are used. The old
	# generated ones are of no use then.
	local old
	old=$(docker_site_generated_volumes)
	docker_compose_runner "up -d --force-recreate -V --no-deps --build" || return 1
	# shellcheck disable=SC2086 # one name per word
	docker_volumes_remove $old
}
