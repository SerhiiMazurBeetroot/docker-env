#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# Stop each pre-3.0.0 stack in .env-core/<service> and remove its folder. After `git pull`
# the tracked files are gone, but certificates and .env stay behind as untracked files.
# Safe to repeat: nothing happens once the old folders are gone.
update_system_2_0_8() {
	local base_src="$ENV_DIR/.env-core"
	local services=("nginx" "nghost" "ngrok")
	local service src found=0

	for service in "${services[@]}"; do
		[[ -d "$base_src/$service" ]] && found=1
	done
	((found)) || return 0

	ECHO_YELLOW "Running migration..."

	for service in "${services[@]}"; do
		src="$base_src/$service"
		[[ -d "$src" ]] || continue

		EMPTY_LINE
		ECHO_INFO "Stopping '$service' service..."
		# Subshell: a plain cd here left the whole startup inside the folder deleted below.
		# shellcheck disable=SC2086
		if [[ -f "$src/docker-compose.yml" ]] && (cd "$src" && $DOCKER_COMPOSE_CMD down); then
			ECHO_CYAN "[$service] stopped successfully."
		fi

		ECHO_CYAN "Cleaning up old '$service' directory..."
		if rm -rf "$src"; then
			ECHO_CYAN "Removed [$src]"
		else
			ECHO_RED "Failed to remove [$src]"
		fi
	done
}
