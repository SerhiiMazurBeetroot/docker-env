#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

create_nextjs() {
	unset_variables

	while true; do
		EMPTY_LINE
		ECHO_CYAN "======== Next.js Setup ======="
		ECHO_YELLOW "[0] Return to the previous menu"
		ECHO_GREEN "[1] Docker 🐳"
		ECHO_GREEN "[2] Local"

		actions=$(GET_USER_INPUT "select_one_of")

		case $actions in
		0)
			return 0
			;;
		1)
			docker_create_dispatch nextjs
			unset_variables "PROJECT_TYPE"
			;;
		2)
			create_nextjs_app "$@"
			unset_variables "PROJECT_TYPE"
			;;
		esac
	done
}

create_nextjs_app() {
	unset_variables

	get_domain_name
	check_domain_exists

	if [[ $DOMAIN_EXISTS == 0 ]]; then
		get_project_dir "$@"
		set_custom_args
		check_data_before_continue_callback create_nextjs_app || return 1

		ECHO_INFO "Installing [$DOMAIN_FULL] v.$NEXTJS_VERSION locally..."

		#GET PORT
		get_all_ports || return 1
		export PORT_FRONT=$PORT

		get_project_dir "skip_question"

		# Create DIR
		mkdir -p "$PROJECT_ROOT_DIR"

		install_nextjs

		print_to_file_instances
		nextjs_local_start || return 1
		instances_set_versions "$(nextjs_local_compose_dir)/.env" || true
		notice_project_vars open
	else
		echo_site_exists
		return 1
	fi

}

# create-next-app arguments for a Next.js version, one per line. Shared by the local
# install and the Docker create, so both make the same app.
nextjs_create_args() {
	local version="${1:-}" major
	major="${version%%.*}"
	[[ "$major" =~ ^[0-9]+$ ]] || major=0

	printf '%s\n' "create-next-app@${version}" . --js --eslint --src-dir "--import-alias=@/*" --tailwind
	if ((major >= 15)); then
		printf '%s\n' --app --turbopack
	elif ((major == 14)); then
		printf '%s\n' --app
	fi
}

install_nextjs() {
	cd "$PROJECT_ROOT_DIR" || {
		ECHO_ERROR "Cannot cd into $PROJECT_ROOT_DIR"
		return 1
	}

	local npx_cmd=(npx)
	local arg
	while IFS= read -r arg; do
		npx_cmd+=("$arg")
	done < <(nextjs_create_args "$NEXTJS_VERSION")

	"${npx_cmd[@]}"

	npm i

	cd - >/dev/null || return 1
}
