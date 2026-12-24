#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# A site's own commands, from "hooks" in its .docker-env.yml (read by core/cli_config.sh):
#   post-start      after Start, Restart and Rebuild (docker_start_project, docker_restart)
#   post-import-db  after a dump is imported (database_import)
#   post-create     once, after docker-env create --from made the site
# The menu, the Web UI and the docker-env commands all go through those functions.
#
# The file comes with a repository, so its commands only ever run inside the site's
# containers: a line is handed to the container's shell and never evaluated here.
# DOCKER_ENV_HOOKS=0 in the environment turns hooks off.

# The selected site's .docker-env.yml: in its folder, else in its content folder, else in the
# one theme, plugin or other folder two levels inside that has it.
site_hooks_file() {
	local root="${PROJECT_ROOT_DIR:-}" content dir path
	local -a found=() inside=()

	[[ -n "$root" ]] || return 1
	content=$(webui_clone_paths "${PROJECT_TYPE:-}" | head -n 1)
	[[ -n "$content" && "$content" != "." ]] && inside=("$root/$content")

	for dir in "$root" ${inside[@]+"${inside[@]}"}; do
		if [[ -f "$dir/$CLI_CONFIG_FILE" && ! -L "$dir/$CLI_CONFIG_FILE" ]]; then
			printf '%s' "$dir/$CLI_CONFIG_FILE"
			return 0
		fi
	done

	[[ ${#inside[@]} -gt 0 ]] || return 1
	# Bedrock keeps its themes and plugins deeper than its content folder.
	[[ "$PROJECT_TYPE" == "bedrock" ]] && inside+=("$root/$content/web/app")
	for dir in "${inside[@]}"; do
		for path in "$dir"/*/"$CLI_CONFIG_FILE" "$dir"/*/*/"$CLI_CONFIG_FILE"; do
			# A package's own file is not this site's.
			case "${path#"$root"}" in
			*/vendor/* | */node_modules/*) continue ;;
			esac
			[[ -f "$path" && ! -L "$path" ]] && found+=("$path")
		done
	done
	[[ ${#found[@]} -gt 0 ]] || return 1
	if [[ ${#found[@]} -gt 1 ]]; then
		ECHO_WARN_YELLOW "Several folders of ${DOMAIN_NAME} have a ${CLI_CONFIG_FILE}, so its hooks and commands are not used. Keep one, or put one in the site's folder." >&2
		return 1
	fi
	printf '%s' "${found[0]}"
}

# Right after a start the containers run before WordPress is copied and the database answers.
_site_hooks_wait() {
	docker_wait_wp_copied || return 1
	[[ "${DB_TYPE:-0}" != "0" && -n "${DOCKER_CONTAINER_DB:-}" ]] || return 0
	container_is_running "$DOCKER_CONTAINER_DB" || return 0
	database_wait_ready
}

# _site_hook_exec LINE [ARGS...]: runs LINE, with ARGS as its "$@", with sh in the container of
# its first word (wp, composer, artisan, npm), or in the app container, from the current folder
# as docker-env <command> does. wp and artisan mean the same as in "docker-env wp" and
# "docker-env artisan". Also for the site's own commands (tools/commands/commands.sh).
_site_hook_exec() {
	local line="$1" cmd container workdir=""
	shift
	# shellcheck disable=SC2016 # for the container's shell
	local setup='wp() { command wp --allow-root "$@"; }; artisan() { php artisan "$@"; }; '

	cmd="${line%%[[:space:]]*}"
	case "$cmd" in
	wp | composer | artisan | npm) ;;
	*) cmd="shell" ;;
	esac

	if [[ "$cmd" == "composer" && ("$PROJECT_TYPE" == "laravel" || "$PROJECT_TYPE" == "php") ]]; then
		_cli_site_composer_image sh -c "$line" sh "$@"
		return
	fi
	if ! container=$(cli_site_container "$cmd"); then
		_cli_site_error "${cmd} does not work in $(project_field label) sites (${DOMAIN_NAME})."
		return 1
	fi
	if ! container_is_running "$container"; then
		_cli_site_error "${container} is not running. Start the site first."
		return 1
	fi

	_cli_site_options "$cmd"
	[[ "$cmd" == "artisan" ]] || workdir=$(_cli_site_workdir "$container")
	[[ -n "$workdir" ]] && CLI_SITE_OPTIONS+=(-w "$workdir")
	_cli_site_tty
	docker exec "$CLI_SITE_TTY" ${CLI_SITE_OPTIONS[@]+"${CLI_SITE_OPTIONS[@]}"} "$container" sh -c "${setup}${line}" sh "$@"
}

# site_hooks_run post-start|post-import-db|post-create: the selected site's commands for that
# moment, in order. The first that fails ends them and returns 1; what came before (the
# start, the import) is done and stays, so its callers go on.
site_hooks_run() {
	local event="$1" file json line status=0
	local -a commands=()

	[[ "${DOCKER_ENV_HOOKS:-1}" != "0" ]] || return 0
	load_system_modules
	file=$(site_hooks_file) || return 0
	grep -q '^hooks:' "$file" || return 0
	if ! json=$(cli_config_parse "$file"); then
		ECHO_ERROR "The ${event} hooks did not run: ${file} could not be read."
		return 1
	fi
	while IFS= read -r line; do
		[[ -n "$line" ]] && commands+=("$line")
	done < <(jq -r --arg event "$event" '.hooks[$event][]?' <<<"$json")
	[[ ${#commands[@]} -gt 0 ]] || return 0

	ECHO_YELLOW "Running the ${event} hooks of ${DOMAIN_NAME}..."
	if ! _site_hooks_wait </dev/null; then
		ECHO_ERROR "The ${event} hooks did not run: ${DOMAIN_NAME} was not ready in time."
		return 1
	fi
	for line in "${commands[@]}"; do
		printf '> %s\n' "$line"
		# No input: nobody may be there to answer, and a caller may be reading a list.
		(cd "${file%/*}" && _site_hook_exec "$line") </dev/null || status=$?
		if [[ $status -ne 0 ]]; then
			# Doubled: ECHO_ERROR reads backslashes.
			ECHO_ERROR "A ${event} hook failed (exit code ${status}), so the ones after it did not run: ${line//\\/\\\\}"
			return 1
		fi
	done
	ECHO_GREEN "The ${event} hooks are done."
}
