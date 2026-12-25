#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

docker_create_require_nginx() {
	if [[ ${NGINX_EXISTS:-0} -ne 1 ]]; then
		ECHO_ERROR "Nginx container not running"
		return 1
	fi
}

# Compose failed after the tree, catalog row, and maybe some containers exist.
# Hosts are removed too when a line was already written.
docker_create_rollback() {
	local compose_dir="${CREATE_COMPOSE_DIR:-${PROJECT_DOCKER_DIR:-}}"

	ECHO_ERROR "Create failed. Removing the partial site [${DOMAIN_NAME:-}]."

	if [[ -n "$compose_dir" && -f "$compose_dir/docker-compose.yml" ]]; then
		docker_compose_runner "down -v --remove-orphans" "$compose_dir" || true
	fi

	INSTANCES_STATUS="remove"
	delete_site_data || true
}

docker_create_require_new_site() {
	if [[ ${DOMAIN_EXISTS:-0} != 0 ]]; then
		echo_site_exists
		return 1
	fi
}

# Local template for TYPE: the sibling checkout first, then the copy bundled
# in this repo. A folder counts only when it has at least one file.
docker_create_local_template_dir() {
	local type="${1:-${PROJECT_TYPE:-}}" dir
	for dir in \
		"$ENV_DIR/../docker-env-templates/docker-env-template-${type}" \
		"$ENV_DIR/.env-core/templates/${type}"; do
		if [[ -d "$dir" ]] && [[ -n "$(find "$dir" -type f -not -path '*/.git/*' -print -quit 2>/dev/null)" ]]; then
			printf '%s' "$dir"
			return 0
		fi
	done
	return 1
}

docker_create_template_url() {
	printf '%s-%s.git' "${TEMPLATES_REPO:-}" "${1:-${PROJECT_TYPE:-}}"
}

# Runs before any question, so a type without a template fails at once
# instead of after the domain and versions were asked.
#   CREATE_TEMPLATE_SOURCE=github (default)  the GitHub repo must answer.
#   CREATE_TEMPLATE_SOURCE=local             a local template must exist.
docker_create_template_check() {
	local type="${1:-${PROJECT_TYPE:-}}" url

	if [[ ${CREATE_TEMPLATE_SOURCE:-github} == "local" ]]; then
		if docker_create_local_template_dir "$type" >/dev/null; then
			return 0
		fi
		ECHO_ERROR "No local template for ${type}."
		ECHO_INFO "Looked in ../docker-env-templates/docker-env-template-${type} and .env-core/templates/${type}."
		return 1
	fi

	if ! command -v git >/dev/null 2>&1; then
		ECHO_ERROR "git is not installed"
		return 1
	fi

	url=$(docker_create_template_url "$type")
	if ! GIT_TERMINAL_PROMPT=0 git ls-remote --exit-code "$url" HEAD >/dev/null 2>&1; then
		ECHO_ERROR "Template repository for ${type} is not reachable: ${url}"
		ECHO_INFO "Check the network, or set CREATE_TEMPLATE_SOURCE=local to copy a local template."
		return 1
	fi
}

docker_create_copy_local_template() {
	local src

	src=$(docker_create_local_template_dir "${PROJECT_TYPE:-}") || {
		ECHO_ERROR "Local template not found for ${PROJECT_TYPE:-}"
		return 1
	}

	ECHO_INFO "Using local template ${src}"
	if command -v rsync >/dev/null 2>&1; then
		rsync -a --exclude .git "$src/" "$PROJECT_ROOT_DIR/"
	else
		# Git Bash has no rsync.
		mkdir -p "$PROJECT_ROOT_DIR"
		tar -C "$src" --exclude=.git -cf - . | tar -C "$PROJECT_ROOT_DIR" -xf -
	fi
}

# core.autocrlf=false: Git for Windows would give the scripts Windows line ends, and they
# run in Linux containers.
docker_create_clone_template() {
	local url
	url=$(docker_create_template_url "${PROJECT_TYPE:-}")
	GIT_TERMINAL_PROMPT=0 git clone -c core.autocrlf=false --depth 1 "$url" "$PROJECT_ROOT_DIR" || return
	# A new site starts without the template's history, as a local copy does
	# (--exclude .git): its Git tab must not show the template repository, and the
	# user's own repository can take its place.
	rm -rf "${PROJECT_ROOT_DIR:?}/.git"
}

# For a type whose app is generated (CREATE_SCAFFOLD): the generator fills the empty
# site folder, then only the template's docker/ folder is added (Dockerfiles, compose
# file, .env.example). The rest of the template is not used.
docker_create_scaffold_with_docker_files() {
	local source="${1:-github}" tmp src

	if ! declare -F "${CREATE_SCAFFOLD:-}" >/dev/null 2>&1; then
		ECHO_ERROR "Scaffold step missing: ${CREATE_SCAFFOLD:-}"
		return 1
	fi
	"$CREATE_SCAFFOLD" || return 1

	tmp=$(mktemp -d "${TMPDIR:-/tmp}/docker-env-template.XXXXXX") || return 1
	if [[ "$source" == "local" ]]; then
		src=$(docker_create_local_template_dir "${PROJECT_TYPE:-}") || {
			rm -rf "$tmp"
			ECHO_ERROR "Local template not found for ${PROJECT_TYPE:-}"
			return 1
		}
		ECHO_INFO "Using docker/ from the local template ${src}"
	else
		src="$tmp/template"
		if ! GIT_TERMINAL_PROMPT=0 git clone -c core.autocrlf=false --quiet --depth 1 "$(docker_create_template_url "${PROJECT_TYPE:-}")" "$src"; then
			rm -rf "$tmp"
			return 1
		fi
	fi

	if [[ ! -d "$src/docker" ]]; then
		rm -rf "$tmp"
		ECHO_ERROR "The ${PROJECT_TYPE:-} template has no docker/ folder"
		return 1
	fi
	mkdir -p "$PROJECT_ROOT_DIR/docker"
	cp -R "$src/docker/." "$PROJECT_ROOT_DIR/docker/"
	rm -rf "$tmp"
}

# Optional flags (unset at end of docker_create_project). docker_create_dispatch
# sets these from PROJECT_CREATE_FLAGS in core/available_projects.sh:
#   CREATE_TEMPLATE_SOURCE=github|local
#     github is the default and clones docker-env-template-$PROJECT_TYPE.
#     local copies the sibling checkout, or .env-core/templates/$PROJECT_TYPE.
#     docker_create_template_check verifies the source before any question.
#   CREATE_COMPOSE_CMD="up -d"
#   CREATE_COMPOSE_DIR=
#   CREATE_ENV_FILE=
#   CREATE_WP_SALTS=1  add random WordPress salts to the site's .env (env_add_wp_salts)
#   CREATE_SCAFFOLD=<function>
#     the app comes from that function (create-next-app for Next.js); the template
#     only adds its docker/ folder (docker_create_scaffold_with_docker_files).
#   CREATE_SERVICES=mail,phpmyadmin|none
#     which extra containers the site gets (docker_services_pick); unset keeps them all.
#     An option of the create command (webui_create_project), not a catalog flag.
#   CREATE_SYNC_PORT_FRONT=1
#   CREATE_SKIP_PERMISSIONS=1
#   CREATE_SKIP_DOCKER_RESTART=1
docker_create_project() {
	local after_up="${1:-}"
	local notice_mode="${2:-open}"

	ECHO_INFO "Setting up Docker containers for $DOMAIN_FULL"

	# Before anything is written, so a failure leaves nothing to clean up.
	get_all_ports || return 1
	if [[ ${CREATE_SYNC_PORT_FRONT:-0} -eq 1 ]]; then
		export PORT_FRONT=$PORT
	fi

	# get_project_dir sets DB_NAME back to the type's default: keep the chosen one.
	local db_name="${DB_NAME:-}"
	get_project_dir "skip_question"
	DB_NAME="${db_name:-${DB_NAME:-}}"
	print_to_file_instances "building"
	# Retry install repeats them (instances.sh).
	instances_set_create_choices || true
	mkdir -p "$PROJECT_ROOT_DIR"

	# github | local. Export CREATE_TEMPLATE_SOURCE=local to skip the clone.
	local template_source="github"
	if [[ ${CREATE_TEMPLATE_SOURCE:-github} == "local" ]]; then
		template_source="local"
	fi

	# Every template failure removes the half-created site.
	local template_step="docker_create_clone_template"
	if [[ $template_source == "local" ]]; then
		template_step="docker_create_copy_local_template"
	fi
	local -a template_args=()
	if [[ -n "${CREATE_SCAFFOLD:-}" ]]; then
		template_step="docker_create_scaffold_with_docker_files"
		template_args=("$template_source")
	fi
	if ! "$template_step" "${template_args[@]+"${template_args[@]}"}"; then
		ECHO_ERROR "Could not get the ${PROJECT_TYPE:-} template."
		docker_create_rollback
		return 1
	fi

	replace_templates_files
	# GitHub stays the source. In development, local Dockerfiles can still
	# replace the cloned ones without copying the whole template.
	if [[ $template_source == "github" && ${ENV_MODE:-} == "development" ]]; then
		docker_overlay_bundled_dockerfiles
	fi
	replace_variables

	if [[ -n "${CREATE_ENV_FILE:-}" ]]; then
		env_create "$CREATE_ENV_FILE"
	else
		env_create
	fi
	[[ "yes" == "${MULTISITE:-}" ]] && wp_multisite_env
	if [[ ${CREATE_WP_SALTS:-0} -eq 1 ]] && ! env_add_wp_salts "${CREATE_ENV_FILE:-$PROJECT_DOCKER_DIR/.env}"; then
		ECHO_ERROR "Could not add the WordPress salts to the site's .env"
		docker_create_rollback
		return 1
	fi
	if [[ -n "${CREATE_SERVICES:-}" ]] && ! docker_services_pick "$CREATE_SERVICES" "${CREATE_COMPOSE_DIR:-${PROJECT_DOCKER_DIR:-}}"; then
		docker_create_rollback
		return 1
	fi
	# The Web UI shows a site's versions from its row in instances.json.
	instances_set_versions "${CREATE_COMPOSE_DIR:-${PROJECT_DOCKER_DIR:-}}/.env" || true

	EMPTY_LINE
	ECHO_GREEN "Docker compose file set and container can be built and started"
	ECHO_TEXT "Starting Container"
	EMPTY_LINE

	# A missing image fails here in seconds, before any pull or build.
	if ! docker_images_require "${CREATE_COMPOSE_DIR:-${PROJECT_DOCKER_DIR:-}}"; then
		docker_create_rollback
		return 1
	fi

	if ! docker_compose_runner "${CREATE_COMPOSE_CMD:-up -d}" "${CREATE_COMPOSE_DIR:-}"; then
		docker_create_rollback
		return 1
	fi

	instances_set_status "active"
	ECHO_SUCCESS "Containers Started"

	# A hosts failure must not skip WordPress install. The browser would stay on the setup screen.
	if ! setup_hosts_file add; then
		ECHO_WARN_RED "Could not update the hosts file. Project setup will continue."
	fi
	if [[ ${CREATE_SKIP_PERMISSIONS:-0} -ne 1 ]]; then
		fix_permissions
	fi
	notice_windows_host add
	# Containers were just started. Restarting them here kills MariaDB and the
	# WordPress copy before the first boot finishes. Nginx still needs a reload
	# so the new host is picked up.
	if [[ ${CREATE_SKIP_DOCKER_RESTART:-0} -ne 1 ]]; then
		docker_nginx_restart || true
	fi

	# A failed install step fails the create (the Web UI reports it), but the
	# site is kept: its containers run and the output says what to fix.
	local after_status=0
	if [[ -n "$after_up" ]]; then
		"$after_up" || after_status=$?
	fi

	# Then the site itself must answer: an error page fails the create the same way
	# (docker_site_check.sh).
	local check_failed=0
	if [[ $after_status -eq 0 ]] && ! site_check "$DOMAIN_FULL"; then
		check_failed=1
		after_status=1
	fi

	if [[ $after_status -eq 0 ]]; then
		instances_set_install ok || true
		notice_project_vars "$notice_mode"
	else
		instances_set_install failed || true
		EMPTY_LINE
		if [[ $check_failed -eq 1 ]]; then
			ECHO_ERROR "The ${PROJECT_TYPE:-} site $DOMAIN_FULL was installed, but it answers with an error (see above)."
		else
			ECHO_ERROR "The containers of $DOMAIN_FULL run, but installing the ${PROJECT_TYPE:-} site failed (see the errors above)."
		fi
		ECHO_INFO "Fix the cause, then run Retry install (3 Sites → the site → More, or the site page in the Web UI). It runs only the steps that did not finish."
	fi

	unset CREATE_COMPOSE_CMD CREATE_COMPOSE_DIR CREATE_ENV_FILE
	unset CREATE_SYNC_PORT_FRONT CREATE_SKIP_PERMISSIONS CREATE_SKIP_DOCKER_RESTART CREATE_SCAFFOLD
	return "$after_status"
}
