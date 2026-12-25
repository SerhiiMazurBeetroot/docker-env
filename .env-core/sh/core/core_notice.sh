#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# What is left to do by hand in the Windows hosts file, when it could not be changed.
notice_windows_host() {
	local question="${1:-}" file

	is_windows_computer || return 0
	file=$(windows_hosts_path)

	if [[ "$question" == "add" ]] && ! _hosts_has_token "$file" "$DOMAIN_FULL"; then
		ECHO_INFO "For Windows User"
		ECHO_GREEN "Add this line to the Windows hosts file, as administrator:"
		ECHO_GREEN "127.0.0.1 ${DOMAIN_FULL}${HOST_EXTRA:+ $HOST_EXTRA}"
		ECHO_TEXT 'C:\Windows\System32\drivers\etc\hosts'
	elif [[ "$question" == "rem" ]] && _hosts_has_token "$file" "$DOMAIN_FULL"; then
		ECHO_INFO "For Windows User"
		ECHO_GREEN "Remove the line with ${DOMAIN_FULL} from the Windows hosts file, as administrator:"
		ECHO_TEXT 'C:\Windows\System32\drivers\etc\hosts'
	fi
}

notice_project_urls() {
	OPEN_LINK=${1:-}

	if [[ "$OPEN_LINK" == 'open' || "$OPEN_LINK" == 'preview' ]]; then
		ECHO_INFO "Project URLs:"

		URLkeys=("DOMAIN_FULL" "DOMAIN_FRONT" "DOMAIN_ADMIN" "DOMAIN_DB" "DOMAIN_MAIL")
		for key in "${URLkeys[@]}"; do
			value="${!key}"

			if [[ -n "$value" ]]; then
				ECHO_KEY_VALUE "$key:" "https://$value"
			fi
		done

		notice_project_ips "$OPEN_LINK"

		if [[ "$OPEN_LINK" == 'open' && ${TEST_RUNNING:-0} -ne 1 ]]; then
			if command -v google-chrome &>/dev/null; then
				google-chrome "https://$DOMAIN_FULL" || true
			else
				echo "Google Chrome is not installed. Skipping opening URL."
			fi
		fi
	fi
}

notice_project_ips() {
	OPEN_LINK=${1:-}

	load_project_modules

	local services=()

	case "${PROJECT_TYPE:-}" in
	wordpress | projects)
		services=(
			"wordpress:" #don't need port here
		)
		;;
	elasticsearch)
		services=(
			"elasticsearch:9200"
			"kibana:5601"
		)
		;;
	directus)
		services=(
			"directus:8055"
		)
		;;
	directus_nextjs)
		services=(
			"nextjs:3000"
			"directus:8055"
		)
		;;
	wordpress_nextjs)
		services=(
			"nextjs:3000"
			"wordpress:"
		)
		;;
	laravel)
		services=(
			"laravel:"
		)
		;;
	*)
		services=()
		;;
	esac

	ECHO_INFO "Project IPs:"

	for service_info in "${services[@]:-}"; do
		[[ -z "$service_info" ]] && continue # skip empty entries

		service=${service_info%%:*}
		port=${service_info#*:}

		[[ -z "$service" ]] && continue # skip if service still empty

		get_docker_ip "$DOMAIN_NAME-$service"

		if [[ -n "${DOCKER_IP:-}" ]]; then
			DOMAIN=$(echo "$service" | tr '[:lower:]' '[:upper:]')

			if [[ "$port" != "$service" ]]; then
				URL="$DOCKER_IP:$port"
			else
				URL="$DOCKER_IP"
			fi

			ECHO_KEY_VALUE "DOMAIN_$DOMAIN:" "http://$URL"
		fi
	done

	env_file_load
}

notice_project_vars() {
	local OPEN_LINK=${1:-}
	ECHO_INFO "Project variables:"

	ECHO_KEY_VALUE "PROJECT_TYPE:" "$PROJECT_TYPE"
	ECHO_KEY_VALUE "DOMAIN_NAME:" "$DOMAIN_NAME"

	for arg in "${ARGS[@]}"; do
		if [[ -n "${!arg:-}" ]]; then
			ECHO_KEY_VALUE "$arg:" "${!arg}"
		fi
	done

	notice_project_urls "$OPEN_LINK"
	notice_windows_project_vars

	ECHO_YELLOW "You can find this info in the file [${PROJECT_DOCKER_DIR}/.env]"
	EMPTY_LINE
}

notice_windows_project_vars() {
	if is_windows_computer; then
		ECHO_KEY_VALUE "HOST_NAME:" "127.0.0.1 $DOMAIN_FULL"
		ECHO_TEXT 'C:\Windows\System32\drivers\etc\hosts'
	fi
}

notice_composer() {
	if [[ ${COMPOSER_ISSUE:-} ]]; then
		ECHO_ERROR "There are problems with composer.json"
		ECHO_INFO "Please update composer.json file in your theme."
		ECHO_INFO "Choose Docker actions and update composer"
		EMPTY_LINE
	fi
}

notice_compose_v2() {
	docker_compose_version

	if [[ ${COMPOSE_VERSION:-} == 1 ]]; then
		ECHO_INFO "Please install docker compose V2."
		ECHO_INFO "See docs/troubleshooting.md"
		EMPTY_LINE
	fi
}
