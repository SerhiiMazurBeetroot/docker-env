#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

cli_catalog() {
	if [[ -f "${FILE_SETTINGS:-}" ]]; then
		env_mode >&2
	fi

	project_catalog_emit_json
}

cli_usage() {
	local i

	if [[ -f "${FILE_SETTINGS:-}" ]]; then
		env_mode
	fi

	echo "Usage:"
	echo "  docker-env"
	echo "  docker-env create --type wordpress --name blog"
	echo "  docker-env create --type wordpress --name blog --domain dev.blog.local"
	echo "  docker-env create --from https://github.com/you/blog.git"
	echo "  docker-env catalog --json"
	echo "  docker-env port list"
	echo "  docker-env port kill"
	echo "  docker-env port kill 3001"
	echo
	echo "In a site's folder:"
	echo "  docker-env describe"
	echo "  docker-env describe --json"
	echo "  docker-env config"
	echo "  docker-env start"
	echo "  docker-env stop"
	echo "  docker-env shell"
	echo "  docker-env logs -f"
	echo "  docker-env wp plugin list"
	echo "  docker-env composer install"
	echo "  docker-env artisan migrate"
	echo "  docker-env npm install"
	echo "  docker-env run"
	echo "  docker-env run <your command>"
	echo "  docker-env db import dump.sql"
	echo "  docker-env db export"
	echo "  docker-env db snapshot"
	echo
	echo "Types:"

	build_visible_projects
	for ((i = 0; i < ${#AVAILABLE_PROJECTS[@]}; i++)); do
		echo "  ${AVAILABLE_PROJECTS[$i]}"
	done
}

cli_create() {
	local type="" name="" domain="" from=""

	while [[ $# -gt 0 ]]; do
		case "$1" in
		--type)
			[[ $# -ge 2 ]] || {
				ECHO_ERROR "--type needs a value"
				return 1
			}
			type="$2"
			shift 2
			;;
		--name)
			[[ $# -ge 2 ]] || {
				ECHO_ERROR "--name needs a value"
				return 1
			}
			name="$2"
			shift 2
			;;
		--domain)
			[[ $# -ge 2 ]] || {
				ECHO_ERROR "--domain needs a value"
				return 1
			}
			domain="$2"
			shift 2
			;;
		--from)
			[[ $# -ge 2 && -n "$2" ]] || {
				ECHO_ERROR "--from needs a repository's address or folder"
				return 1
			}
			from="$2"
			shift 2
			;;
		-h | --help)
			cli_usage
			return 0
			;;
		*)
			ECHO_ERROR "Unknown option: $1"
			cli_usage
			return 1
			;;
		esac
	done

	if [[ -n "$from" && -n "$type" ]]; then
		ECHO_ERROR "With --from the type comes from the repository's .docker-env.yml: leave --type out"
		return 1
	fi
	if [[ -z "$from" && (-z "$type" || -z "$name") ]]; then
		ECHO_ERROR "create needs --type and --name"
		cli_usage
		return 1
	fi

	healthcheck

	if [[ -n "$domain" ]] && ! is_safe_hostname "$domain"; then
		ECHO_ERROR "Invalid domain. Use letters, numbers, dots, and hyphens only."
		return 1
	fi

	build_visible_projects
	if [[ -n "$from" ]]; then
		cli_create_from "$from" "$name" "$domain"
		return
	fi

	local allowed=0 id
	for id in "${AVAILABLE_PROJECTS[@]}"; do
		if [[ "$id" == "$type" ]]; then
			allowed=1
			break
		fi
	done

	if [[ "$allowed" -ne 1 ]]; then
		ECHO_ERROR "Unsupported project type: $type"
		cli_usage
		return 1
	fi

	export CLI_NONINTERACTIVE=1
	export CLI_NAME="$name"
	export CLI_DOMAIN="$domain"
	PROJECT_TYPE="$type"
	SETUP_ACTION="create"
	SETUP_TYPE=1

	create_project_by_type "$type"
}

cli_dispatch() {
	local cmd="${1:-}"

	if [[ $# -gt 0 ]]; then
		shift
	fi

	case "$cmd" in
	create)
		cli_create "$@"
		;;
	catalog)
		if [[ "${1:-}" == "--json" || -z "${1:-}" ]]; then
			cli_catalog
		else
			ECHO_ERROR "Usage: docker-env catalog --json"
			return 1
		fi
		;;
	help | -h | --help)
		cli_usage
		;;
	port)
		cli_port "$@"
		;;
	wp | composer | artisan | npm | shell)
		cli_site_exec "$cmd" "$@"
		;;
	describe)
		cli_describe "$@"
		;;
	config)
		cli_config "$@"
		;;
	db)
		cli_db "$@"
		;;
	run)
		cli_site_run "$@"
		;;
	logs)
		cli_site_logs "$@"
		;;
	start | stop)
		cli_site_power "$cmd" "$@"
		;;
	*)
		ECHO_ERROR "Unknown command: $cmd"
		cli_usage
		return 1
		;;
	esac
}
