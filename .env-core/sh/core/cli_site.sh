#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# Commands for the site you are in: docker-env wp | composer | artisan | npm | shell | logs |
# start | stop | run. The site is found from the current folder, so nothing asks which one.
#
# Only the command's own output goes to stdout ("docker-env wp option get home > file"), and
# its exit code is docker-env's exit code. docker-env's messages go to stderr.

# To stderr, and without DOMAIN_NAME: a mistyped command is not a failure of the site, so it
# must not become the notice on its Web UI card (see echo_site_exists).
_cli_site_error() {
	DOMAIN_NAME="" ECHO_ERROR "$1" >&2
}

# _cli_site_rel PATH: PATH relative to the docker-env folder, or 1 when it is outside. Both
# are also tried with symlinks resolved: Docker and the shell may name one folder differently.
_cli_site_rel() {
	local path="$1" root="${ENV_DIR%/}" real

	if [[ "$path" != "$root"/* ]]; then
		root=$(cd "$ENV_DIR" && pwd -P) || return 1
		real=$(cd "$path" 2>/dev/null && pwd -P) || real="$path"
		path="$real"
		[[ "$path" == "$root"/* ]] || return 1
	fi
	printf '%s' "${path#"$root"/}"
}

# Name of the site whose folder ({type}/{host}) holds the current folder.
cli_site_name() {
	local rel domain type full _status

	rel=$(_cli_site_rel "$PWD") || return 1
	while IFS=$'\t' read -r domain type full _status; do
		if [[ -n "$full" && "$rel/" == "$type/$full/"* ]]; then
			printf '%s' "$domain"
			return 0
		fi
	done < <(instances_visible_sites)
	return 1
}

# Loads the site of the current folder (DOMAIN_NAME, PROJECT_*, DOCKER_CONTAINER_APP).
cli_site_select() {
	local name

	load_project_modules
	if ! name=$(cli_site_name); then
		# A repository cloned by hand, not a site yet.
		if name=$(cli_config_find); then
			_cli_site_error "This folder is not in a docker-env site, but it can become one: docker-env create --from \"${name}\""
			return 1
		fi
		_cli_site_error "This folder is not in a docker-env site. Go to the site's folder first, for example: cd \"${ENV_DIR}/wordpress/dev.blog.local\""
		return 1
	fi
	DOMAIN_NAME="$name"
	PROJECT_TYPE=""
	get_project_dir "skip_question" >&2
}

# cli_site_container COMMAND: the container that runs COMMAND for the selected site type, or
# 1 when that type does not have it.
cli_site_container() {
	case "$1:${PROJECT_TYPE:-}" in
	wp:wordpress | wp:projects | wp:bedrock | wp:wordpress_nextjs | \
		composer:wordpress | composer:projects | composer:bedrock | composer:wordpress_nextjs | \
		artisan:laravel | \
		npm:nextjs | npm:directus_nextjs | npm:nodejs_api | \
		shell:* | logs:*)
		printf '%s' "$DOCKER_CONTAINER_APP"
		;;
	npm:wordpress_nextjs)
		printf '%s' "${DOMAIN_NAME}-nextjs"
		;;
	*)
		return 1
		;;
	esac
}

# The current folder's path inside the container, when a mount under the container's working
# folder holds it; else nothing, and the command runs in the working folder. So composer in a
# theme's folder works on that theme, and relative file names mean the same file.
_cli_site_workdir() {
	local container="$1" here workdir="" source target rel best=-1 result=""

	here=$(_cli_site_rel "$PWD") || return 0
	{
		IFS= read -r workdir || true
		workdir="${workdir%/}"
		while IFS=$'\t' read -r source target; do
			target="${target%/}"
			[[ -n "$target" && "$target/" == "$workdir"/* ]] || continue
			# Docker Desktop can report a computer's folder as /host_mnt/<folder>.
			rel=$(_cli_site_rel "${source#/host_mnt}") || continue
			if [[ "$here/" == "$rel/"* ]] && ((${#rel} > best)); then
				best=${#rel}
				result="${target}${here#"$rel"}"
			fi
		done
	} < <(docker inspect -f '{{.Config.WorkingDir}}{{range .Mounts}}{{if eq .Type "bind"}}{{"\n"}}{{.Source}}{{"\t"}}{{.Destination}}{{end}}{{end}}' "$container" 2>/dev/null)
	printf '%s' "$result"
}

# Sets CLI_SITE_TTY: -it at a terminal; only -i in a pipe, a script or an IDE task, where
# Docker refuses -t. A variable, not printed: inside $(…) stdout is never a terminal.
_cli_site_tty() {
	CLI_SITE_TTY="-i"
	if [[ -t 0 && -t 1 ]]; then
		CLI_SITE_TTY="-it"
	fi
}

# Sets CLI_SITE_OPTIONS: the docker exec options wp | composer | artisan | npm | shell needs.
_cli_site_options() {
	CLI_SITE_OPTIONS=()
	case "$1" in
	composer) CLI_SITE_OPTIONS=(-e COMPOSER_ALLOW_SUPERUSER=1) ;;
	# As you, so the files it makes are yours. That user has no home folder in the image, and
	# tinker needs one to write to.
	artisan) CLI_SITE_OPTIONS=(-u "$(_cli_site_user)" -e HOME=/tmp) ;;
	esac
}

# You, as uid:gid. The Web UI's container runs as root: there, the owner of the site's folder.
_cli_site_user() {
	if [[ "$(id -u)" == "0" ]]; then
		stat -c '%u:%g' "$PROJECT_ROOT_DIR" 2>/dev/null || stat -f '%u:%g' "$PROJECT_ROOT_DIR"
		return
	fi
	printf '%s:%s' "$(id -u)" "$(id -g)"
}

# _cli_site_composer_image COMMAND [ARGS...]: Laravel and PHP images have no Composer, so
# COMMAND runs in a throwaway container on the app's folder, as the menu's Composer items do:
# the site does not have to be running.
_cli_site_composer_image() {
	local dir="$PROJECT_ROOT_DIR" workdir="/app" here app

	if [[ "$PROJECT_TYPE" == "laravel" ]]; then
		dir="$PROJECT_ROOT_DIR/src"
	elif [[ -f "$dir/app/composer.json" || (! -f "$dir/composer.json" && -d "$dir/app") ]]; then
		dir="$dir/app"
	fi
	if [[ ! -d "$dir" ]]; then
		_cli_site_error "App folder not found: $dir"
		return 1
	fi

	here=$(_cli_site_rel "$PWD") || here=""
	app=$(_cli_site_rel "$dir") || app="$dir"
	[[ "$here" == "$app"/* ]] && workdir="/app/${here#"$app"/}"

	_cli_site_tty
	docker run --rm "$CLI_SITE_TTY" \
		-u "$(_cli_site_user)" \
		-e COMPOSER_HOME=/tmp/composer \
		-v "$dir":/app \
		-w "$workdir" \
		composer:2 \
		"$@"
}

# cli_site_exec wp|composer|artisan|npm|shell [ARGS...]
cli_site_exec() {
	local cmd="$1" container workdir=""
	local -a run=()
	shift

	cli_site_select || return 1

	if [[ "$cmd" == "composer" && ("$PROJECT_TYPE" == "laravel" || "$PROJECT_TYPE" == "php") ]]; then
		_cli_site_composer_image composer "$@"
		return
	fi

	if ! container=$(cli_site_container "$cmd"); then
		_cli_site_error "docker-env ${cmd} does not work in $(project_field label) sites (${DOMAIN_NAME})."
		return 1
	fi
	if ! container_is_running "$container"; then
		_cli_site_error "${DOMAIN_NAME} is not running. Start it first: docker-env start"
		return 1
	fi

	case "$cmd" in
	wp) run=(wp --allow-root) ;;
	composer) run=(composer) ;;
	artisan) run=(php artisan) ;;
	npm) run=(npm) ;;
	shell) run=(sh) ;;
	esac

	_cli_site_options "$cmd"
	# artisan is only in the app's root, which is the container's working folder.
	[[ "$cmd" == "artisan" ]] || workdir=$(_cli_site_workdir "$container")
	[[ -n "$workdir" ]] && CLI_SITE_OPTIONS+=(-w "$workdir")

	_cli_site_tty
	docker exec "$CLI_SITE_TTY" ${CLI_SITE_OPTIONS[@]+"${CLI_SITE_OPTIONS[@]}"} "$container" "${run[@]}" "$@"
}

# cli_site_run [NAME [ARGS...]]: one of the site's own commands from its .docker-env.yml, or the
# list of them (project/tools/commands/commands.sh).
cli_site_run() {
	local json

	cli_site_select || return 1
	if [[ $# -gt 0 ]]; then
		site_command_run "$@"
		return
	fi
	json=$(site_commands_json) || return 1
	if [[ "$json" == "{}" ]]; then
		_cli_site_error "${DOMAIN_NAME} has no commands of its own. Add them under \"commands:\" in its ${CLI_CONFIG_FILE}."
		return 1
	fi
	site_commands_rows "$json" | awk -F '\t' '{ printf "%-16s %s\n", $1, substr($0, length($1) + 2) }'
}

# cli_site_logs [docker logs options]: the app container's last 80 lines; -f follows them. Also
# for a container that has stopped by itself, when its log matters most.
cli_site_logs() {
	local container

	cli_site_select || return 1
	container=$(cli_site_container logs)
	if ! docker container inspect "$container" >/dev/null 2>&1; then
		_cli_site_error "${DOMAIN_NAME} has no container, so no logs. Start it first: docker-env start"
		return 1
	fi
	docker logs --tail 80 "$@" "$container"
}

# cli_site_power start|stop: the same steps as the site menu and the Web UI.
cli_site_power() {
	local action="$1"
	shift

	if [[ $# -gt 0 ]]; then
		_cli_site_error "docker-env ${action} takes no arguments: it is for the site you are in."
		return 1
	fi

	cli_site_select || return 1
	detect_os
	load_system_modules
	webui_cli_boot

	if [[ "$action" == "stop" ]]; then
		webui_stop_backup
		docker_stop
		return
	fi
	docker_start_project || return 1
	ECHO_GREEN "https://${DOMAIN_FULL}"
}
