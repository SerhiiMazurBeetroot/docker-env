#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

get_project_args() {
	ARGS=()

	case "${PROJECT_TYPE-}" in
	wordpress | bedrock)
		ARGS=(
			DB_NAME
			TABLE_PREFIX
			WP_VERSION
			WP_USER
			WP_PASSWORD
			EMPTY_CONTENT
			MULTISITE
			PHP_VERSION
		)
		;;
	php)
		ARGS=(
			PHP_VERSION
		)
		;;
	wordpress_nextjs)
		ARGS=(
			DB_NAME
			TABLE_PREFIX
			WP_VERSION
			WP_USER
			WP_PASSWORD
			EMPTY_CONTENT
			MULTISITE
			PHP_VERSION
			NODE_VERSION
		)
		;;
	nodejs_api)
		ARGS=(
			NODE_VERSION
		)
		;;
	nextjs)
		ARGS=(
			NEXTJS_VERSION
			NODE_VERSION
		)
		;;
	directus)
		ARGS=(
			DB_NAME
			DIRECTUS_VERSION
		)
		;;
	directus_nextjs)
		ARGS=(
			DB_NAME
			DIRECTUS_VERSION
			NODE_VERSION
		)
		;;
	elasticsearch)
		ARGS=(
			ELASTIC_VERSION
		)
		;;
	laravel)
		ARGS=(
			PHP_VERSION
			LARAVEL_VERSION
			DB_NAME
		)
		;;
	*)
		ARGS=()
		echo "Unsupported project type: ${PROJECT_TYPE-}"
		;;
	esac
}

# project_arg_check NAME VALUE: fails with a message when VALUE can not be used for NAME.
project_arg_check() {
	case "$1" in
	DB_NAME)
		database_name_is_safe "$2" && return 0
		ECHO_ERROR "Invalid DB_NAME. Use letters, digits, _ and - only (up to 63, not starting with -)."
		return 1
		;;
	TABLE_PREFIX)
		database_table_prefix_is_safe "$2" && return 0
		ECHO_ERROR "Invalid TABLE_PREFIX. Use letters, digits and _ only."
		return 1
		;;
	esac
}

set_custom_args() {
	get_project_args
	local skip_user_input=false

	for arg in "${ARGS[@]}"; do
		skip_user_input=false
		case $arg in
		'DB_NAME')
			if [[ ${PROJECT_TYPE:-} == "directus" || ${PROJECT_TYPE:-} == "directus_nextjs" ]]; then
				default_value="directus"
			else
				default_value="db"
			fi
			;;
		'TABLE_PREFIX')
			default_value="wp_"
			;;
		'WP_VERSION')
			get_latest_wp_version
			default_value="$WP_LATEST_VER"
			;;
		'WP_USER')
			default_value="developer"
			;;
		'WP_PASSWORD')
			randpassword
			default_value="1"
			;;
		'EMPTY_CONTENT')
			default_value="no"
			;;
		'MULTISITE')
			default_value="single"
			;;
		'PHP_VERSION')
			get_php_versions
			skip_user_input=true
			;;
		'NODE_VERSION')
			get_nodejs_version
			skip_user_input=true
			;;
		'DIRECTUS_VERSION')
			get_directus_version
			skip_user_input=true
			;;
		'LARAVEL_VERSION')
			get_laravel_version
			skip_user_input=true
			;;
		'ELASTIC_VERSION')
			get_elastic_version
			skip_user_input=true
			;;
		'NEXTJS_VERSION')
			get_nextjs_version
			skip_user_input=true
			;;
		*)
			echo "Unsupported argument: $arg"
			;;
		esac

		if [[ "$skip_user_input" != true ]]; then
			if ! is_safe_ident "$arg"; then
				echo "Unsupported argument: $arg"
				skip_user_input=false
				continue
			fi

			if [[ "$arg" == "WP_PASSWORD" ]]; then
				read -rsp "$(ECHO_ENTER "Enter $arg [default generated]")" user_input
				echo
			else
				read -rp "$(ECHO_ENTER "Enter $arg [default '$default_value']")" user_input
				while [[ -n "$user_input" ]] && ! project_arg_check "$arg" "$user_input"; do
					user_input=""
					read -rp "$(ECHO_ENTER "Enter $arg [default '$default_value']")" user_input || break
				done
			fi
			if [[ -n "$user_input" ]]; then
				printf -v "$arg" '%s' "$user_input"
			else
				printf -v "$arg" '%s' "$default_value"
			fi

			skip_user_input=false
		fi

	done
}

set_project_args() {
	version_catalog_reject_unknown || return 1
	get_project_args

	for arg in "${ARGS[@]}"; do
		case $arg in
		'DB_NAME')
			# CREATE_DB_NAME: the DB_NAME option of the create command (webui_create_project).
			# DB_NAME itself holds the type's default by now, set by get_project_dir.
			if [[ ${PROJECT_TYPE:-} == "directus" && "${CREATE_DB_NAME:-directus}" != "directus" ]]; then
				ECHO_WARN_YELLOW "The Directus template always names its database directus: DB_NAME is not used."
				CREATE_DB_NAME=""
			fi
			DB_NAME="${CREATE_DB_NAME:-${DB_NAME:-}}"
			if [[ ${PROJECT_TYPE:-} == "directus" || ${PROJECT_TYPE:-} == "directus_nextjs" ]]; then
				DB_NAME=${DB_NAME:-"directus"}
			else
				DB_NAME=${DB_NAME:-"db"}
			fi
			project_arg_check DB_NAME "$DB_NAME" || return 1
			;;
		'TABLE_PREFIX')
			TABLE_PREFIX=${TABLE_PREFIX:-"wp_"}
			project_arg_check TABLE_PREFIX "$TABLE_PREFIX" || return 1
			;;
		'WP_VERSION')
			if [[ -z "${WP_VERSION:-}" ]]; then
				get_latest_wp_version
				WP_VERSION="${WP_LATEST_VER:-}"
			fi
			if [[ -z "${WP_VERSION:-}" ]]; then
				ECHO_ERROR "Could not determine the WordPress version."
				return 1
			fi
			;;
		'WP_USER')
			WP_USER=${WP_USER:-"developer"}
			;;
		'WP_PASSWORD')
			[[ ${passw:-} == '' ]] && randpassword

			if [[ ! "${passw:-}" =~ [1-3] ]]; then
				WP_PASSWORD=1
			elif [[ "$passw" -eq 1 ]]; then
				WP_PASSWORD=1
			elif [[ "$passw" -eq 2 ]]; then
				WP_PASSWORD="$WP_PASSWORD"
			fi
			;;
		'EMPTY_CONTENT')
			if [[ ! "${EMPTY_CONTENT:-}" =~ [1-2] ]]; then
				EMPTY_CONTENT="no"
			elif [[ "$EMPTY_CONTENT" -eq 1 ]]; then
				EMPTY_CONTENT="no"
			elif [[ "$EMPTY_CONTENT" -eq 2 ]]; then
				EMPTY_CONTENT="yes"
			elif [[ -z "${EMPTY_CONTENT:-}" ]]; then
				EMPTY_CONTENT="no"
			fi
			;;
		'MULTISITE')
			if [[ ! "${MULTISITE:-}" =~ [1-2] ]]; then
				MULTISITE="no"
			elif [[ "$MULTISITE" -eq 1 ]]; then
				MULTISITE="no"
			elif [[ "$MULTISITE" -eq 2 ]]; then
				MULTISITE="yes"
			elif [[ -z "${MULTISITE:-}" ]]; then
				MULTISITE="no"
			fi
			;;
		'PHP_VERSION')
			get_php_versions "default"
			;;
		'NODE_VERSION')
			get_nodejs_version "default"
			;;
		'DIRECTUS_VERSION')
			get_directus_version "default"
			;;
		'LARAVEL_VERSION')
			get_laravel_version
			;;
		'ELASTIC_VERSION')
			get_elastic_version
			;;
		'NEXTJS_VERSION')
			get_nextjs_version "default"
			;;
		*)
			echo "Unsupported argument: $arg"
			;;
		esac
	done
}

get_project_dir() {
	QUESTION=${1:-}

	get_domain_default_name

	#Beetroot project - DOMAIN_NAME_DEFAULT
	[[ "$SETUP_TYPE" -eq 3 ]] && DOMAIN_NAME_DEFAULT="$DOMAIN_NAME.local"

	#DOMAIN_FULL
	if [[ ${CLI_NONINTERACTIVE:-0} -eq 1 && -n "${CLI_DOMAIN:-}" ]]; then
		DOMAIN_FULL="$CLI_DOMAIN"
	elif [[ $QUESTION == "skip_question" ]]; then
		DOMAIN_FULL=$(instances_get domain_full)
	elif [[ ${CLI_NONINTERACTIVE:-0} -eq 1 ]]; then
		DOMAIN_FULL=""
	elif [[ ${TEST_RUNNING:-0} -ne 1 ]]; then
		ECHO_ENTER "Enter DOMAIN_FULL [default $DOMAIN_NAME_DEFAULT]"
		read -rp "DOMAIN_FULL: " DOMAIN_FULL
	fi

	[[ -z "${DOMAIN_FULL:-}" ]] && DOMAIN_FULL="$DOMAIN_NAME_DEFAULT"

	DOMAIN_FULL=$(sanitize_host_input "$DOMAIN_FULL")

	if ! is_safe_hostname "$DOMAIN_FULL"; then
		ECHO_ERROR "Invalid DOMAIN_FULL. Use letters, numbers, dots, and hyphens only."
		return 1
	fi

	set_project_vars
}
