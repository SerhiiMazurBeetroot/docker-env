#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# Retry install: when a create's install step (or the check after it) failed, the site is
# kept with "install": "failed" in instances.json. This runs the type's install step again
# with INSTALL_RETRY=1, so each step skips what is done already (the Laravel app, an
# installed WordPress, the Breeze build …), then checks the site the way a create does.
# The terminal (3 Sites → More) and the Web UI (webui_install_project) both call it.

# Whether the selected site can retry its install: a type with an install step, and an
# install that failed.
docker_retry_install_available() {
	local type="${1:-${PROJECT_TYPE:-}}" domain="${2:-${DOMAIN_NAME:-}}"

	[[ -n "$(project_field after "$type" 2>/dev/null)" ]] || return 1
	[[ "$(instances_install_state "$domain" 2>/dev/null)" == "failed" ]]
}

docker_retry_install() {
	local after status=0

	docker_require_project_context "======= Retry install ========" || return 1

	after=$(project_field after "$PROJECT_TYPE" 2>/dev/null) || after=""
	if [[ -z "$after" ]] || ! declare -F "$after" >/dev/null 2>&1; then
		ECHO_ERROR "A ${PROJECT_TYPE:-} site has no install step to retry"
		return 1
	fi

	if [[ "$(instances_install_state)" != "failed" ]]; then
		ECHO_ERROR "The install of $DOMAIN_NAME did not fail: nothing to retry"
		return 1
	fi

	if ! container_is_running; then
		ECHO_ERROR "$DOMAIN_NAME is not running. Start it, then retry the install."
		return 1
	fi

	ECHO_INFO "Retrying the install of $DOMAIN_FULL ($PROJECT_TYPE)"

	# What the create knew: the site's .env (versions, WP admin, multisite) and the
	# choices it saved (beetroot, empty content).
	env_load || true
	instances_load_create_choices || true
	if [[ "${WP_ALLOW_MULTISITE:-0}" == "1" ]]; then
		MULTISITE="yes"
	fi

	# The steps may write to the database (WordPress install, Laravel migrations).
	database_auto_backup || true

	INSTALL_RETRY=1
	"$after" || status=$?
	INSTALL_RETRY=0

	if [[ $status -eq 0 ]] && ! site_check "$DOMAIN_FULL"; then
		status=1
	fi

	if [[ $status -ne 0 ]]; then
		EMPTY_LINE
		ECHO_ERROR "The install of $DOMAIN_FULL failed again (see the errors above). Fix the cause and retry, or delete the site and create it again."
		return "$status"
	fi

	instances_set_install ok || true
	ECHO_SUCCESS "The install of $DOMAIN_FULL finished: https://$DOMAIN_FULL"
}
