#!/bin/bash

# shellcheck disable=SC1091

export CORE_VERSION=3.0.0
# Without the alias (an IDE task, a script), DOCKER_ENV_DIR is not set: this file's folder.
export ENV_DIR="${DOCKER_ENV_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)}"

source "${ENV_DIR}/.env-core/sh/common.sh"

source "$ENV_DIR"/.env-core/sh/autoloader.sh

main_actions() {
	healthcheck
	env_logo_startup
	primary_menu
}

if [[ $# -gt 0 ]]; then
	cli_dispatch "$@"
else
	main_actions
fi
