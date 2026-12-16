#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

docker_create_wp_after() {
	wait_for_db
	wp_install_once || return 1
	edit_file_compose_setup_beetroot
	edit_file_gitignore
	# Asks questions: only on a first create, not on Retry install.
	if [[ ${INSTALL_RETRY:-0} -ne 1 ]]; then
		git_clone_menu
	fi
	notice_composer
}
