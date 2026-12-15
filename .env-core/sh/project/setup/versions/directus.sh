#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# Directus releases to offer, newest first: the version catalog (the same list the
# Web UI shows and create accepts), or, without one, the newest release of each of
# the last two majors from GitHub, as the catalog refresh picks them.
directus_versions() {
	local list

	list=$(version_catalog_list directus)
	if [[ -z "$list" ]]; then
		list=$(version_catalog_fetch_directus 2>/dev/null || true)
	fi
	[[ -n "$list" ]] && printf '%s\n' "$list"
}

get_directus_version() {
	QUESTION=${1:-}
	local LIST=()
	local version choice

	while IFS= read -r version; do
		[[ -n "$version" ]] && LIST+=("$version")
	done < <(directus_versions)

	[[ -z "${DIRECTUS_VERSION:-}" ]] || return 0

	DIRECTUS_VERSION="${LIST[0]:-}"
	if [[ -z "$DIRECTUS_VERSION" ]]; then
		ECHO_ERROR "Could not determine the Directus version."
		return 1
	fi

	if [[ ${QUESTION:-} == "default" || ${TEST_RUNNING:-0} -eq 1 || ${CLI_NONINTERACTIVE:-0} -eq 1 ]]; then
		return 0
	fi

	ECHO_ENTER "Enter DIRECTUS_VERSION [default '$DIRECTUS_VERSION']"

	print_list "${LIST[@]}"

	choice=$(GET_USER_INPUT "select_one_of")
	choice=${choice%.*}

	if [[ -n "$choice" ]]; then
		if [[ "$choice" =~ ^[0-9]+$ ]] && ((choice > 0 && choice <= ${#LIST[@]})); then
			DIRECTUS_VERSION="${LIST[$((choice - 1))]}"
		else
			ECHO_WARN_RED "Invalid choice or version. Using default version: $DIRECTUS_VERSION"
			ECHO_GREEN "Set default version: $DIRECTUS_VERSION"
			EMPTY_LINE
		fi
	fi
}
