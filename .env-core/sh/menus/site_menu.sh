#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

site_type_label() {
	local label=""

	if label=$(project_field label "${1:-}"); then
		printf '%s' "$label"
		return 0
	fi

	printf '%s' "${1:-}"
}

site_run_label() {
	if container_is_running; then
		printf 'running'
	else
		printf 'stopped'
	fi
}

site_link_line() {
	local -a bits=()
	local path suffix

	if [[ -n "${DOMAIN_ADMIN:-}" ]]; then
		if [[ "$DOMAIN_ADMIN" == *"/"* ]]; then
			path="/${DOMAIN_ADMIN#*/}"
			case "$path" in
			/login) bits+=("login  /login") ;;
			*) bits+=("admin  $path") ;;
			esac
		else
			suffix="${DOMAIN_ADMIN#"$DOMAIN_FULL"}"
			suffix="${suffix#.}"
			[[ -n "$suffix" ]] && bits+=("admin  $suffix")
		fi
	fi

	if [[ -n "${DOMAIN_DB:-}" ]]; then
		suffix="${DOMAIN_DB#"$DOMAIN_FULL"}"
		suffix="${suffix#.}"
		[[ -n "$suffix" ]] && bits+=("database  $suffix")
	fi

	if [[ -n "${DOMAIN_MAIL:-}" ]]; then
		suffix="${DOMAIN_MAIL#"$DOMAIN_FULL"}"
		suffix="${suffix#.}"
		if [[ "$suffix" == "mail" ]]; then
			bits+=("mail  mailhog")
		elif [[ -n "$suffix" ]]; then
			bits+=("mail  $suffix")
		fi
	fi

	if ((${#bits[@]} == 0)); then
		return 0
	fi

	local joined
	joined=$(printf '%s     ' "${bits[@]}")
	joined="${joined%     }"
	printf '%b%s%b\n' "$YELLOW" "$joined" "$NC"
}

site_menu() {
	load_project_modules

	if [[ -z "${DOMAIN_NAME:-}" ]]; then
		return 0
	fi

	local label url
	label=$(site_type_label "${PROJECT_TYPE:-}")
	url="https://${DOMAIN_FULL:-}"

	while true; do
		local -a labels=()
		local -a keys=()
		local -a hints=()
		local index action key
		local action_label action_hint action_cmd

		labels+=("Open site")
		keys+=("open")
		hints+=("")

		if container_is_running; then
			labels+=("Stop")
			keys+=("stop")
		else
			labels+=("Start")
			keys+=("start")
		fi
		hints+=("")

		labels+=("Shell")
		keys+=("shell")
		hints+=("")

		labels+=("Database")
		keys+=("database")
		hints+=("")

		while IFS=$'\t' read -r action_label action_hint action_cmd; do
			[[ -n "$action_cmd" ]] || continue
			labels+=("$action_label")
			keys+=("$action_cmd")
			hints+=("$action_hint")
		done < <(site_actions_for_type "${PROJECT_TYPE:-}")

		if site_commands_file >/dev/null 2>&1; then
			labels+=("Commands")
			keys+=("commands")
			hints+=("your own, from .docker-env.yml")
		fi

		labels+=("More")
		keys+=("more")
		hints+=("restart, git, archive, remove")

		EMPTY_LINE
		ECHO_CYAN "==== ${DOMAIN_NAME} · ${label} · $(site_run_label) ===="
		ECHO_GREEN "$url"
		site_link_line
		ECHO_YELLOW "[0] Sites"

		for ((index = 0; index < ${#labels[@]}; index++)); do
			menu_row "$((index + 1))" "${labels[$index]}" "${hints[$index]}"
		done

		action=$(GET_USER_INPUT "select_one_of")
		action="${action:-0}"

		if [[ "$action" == "0" ]]; then
			return 0
		fi

		if ((action < 1 || action > ${#keys[@]})); then
			ECHO_WARN_RED "Wrong option"
			continue
		fi

		key="${keys[$((action - 1))]}"
		case "$key" in
		open)
			site_open
			;;
		start)
			docker_start_project
			;;
		stop)
			database_auto_backup
			docker_stop
			;;
		shell)
			site_shell
			;;
		database)
			site_database_menu
			;;
		commands)
			site_commands_menu
			;;
		more)
			if site_more_menu; then
				return
			fi
			;;
		*)
			if declare -F "$key" >/dev/null 2>&1; then
				"$key"
			else
				ECHO_WARN_RED "Unknown action: $key"
			fi
			;;
		esac
	done
}

# Commands: the site's own, from its .docker-env.yml (sh/project/tools/commands/commands.sh).
# Read again each time, so an edited file counts at once.
site_commands_menu() {
	local json name run action
	local -a names=()

	while true; do
		# The file has a mistake, and it was said.
		json=$(site_commands_json) || return 0
		names=()
		EMPTY_LINE
		ECHO_CYAN "==== ${DOMAIN_NAME} · Commands ===="
		ECHO_YELLOW "[0] Return to the site"
		while IFS=$'\t' read -r name run; do
			[[ -n "$name" ]] || continue
			names+=("$name")
			menu_row "${#names[@]}" "$name" "$run"
		done < <(site_commands_rows "$json")

		action=$(GET_USER_INPUT "select_one_of")
		[[ "${action:-0}" == "0" ]] && return 0
		name=$(menu_pick_key "$action" ${names[@]+"${names[@]}"})
		if [[ -z "$name" ]]; then
			ECHO_WARN_RED "Wrong option"
			continue
		fi
		site_command_run "$name" && ECHO_GREEN "${name} is done."
	done
}

site_open_url() {
	local url="$1"

	if [[ -z "$url" ]]; then
		ECHO_ERROR "Site URL is not set"
		return 1
	fi

	ECHO_INFO "$url"

	if [[ "${OSTYPE:-}" == darwin* ]]; then
		open "$url" >/dev/null 2>&1 || true
	elif command -v xdg-open >/dev/null 2>&1; then
		xdg-open "$url" >/dev/null 2>&1 || true
	fi
}

site_open() {
	if [[ -z "${DOMAIN_FULL:-}" ]]; then
		ECHO_ERROR "Site URL is not set"
		return 1
	fi

	site_open_url "https://${DOMAIN_FULL}"
}

site_more_menu() {
	while true; do
		local status mark action retry=0
		status=$(instances_get status || true)

		if [[ "$status" == "inactive" ]]; then
			mark="Mark active"
		else
			mark="Mark inactive"
		fi
		# Only while a create's install failed (docker_retry_install.sh).
		docker_retry_install_available && retry=1

		EMPTY_LINE
		ECHO_CYAN "==== ${DOMAIN_NAME} · More ===="
		ECHO_YELLOW "[0] Return to the site"
		ECHO_GREEN "[1] Restart"
		ECHO_GREEN "[2] Rebuild"
		ECHO_GREEN "[3] Git"
		ECHO_GREEN "[4] Archive / restore (ZIP)"
		ECHO_GREEN "[5] ${mark}"
		ECHO_GREEN "[6] Clone site"
		ECHO_GREEN "[7] Snapshots"
		ECHO_GREEN "[8] Share link"
		ECHO_GREEN "[9] Export site (one file)"
		ECHO_RED "[10] Remove site"
		if [[ $retry -eq 1 ]]; then
			ECHO_YELLOW "[11] Retry install (the create did not finish)"
		fi
		if xdebug_supported_type; then
			ECHO_GREEN "[12] Xdebug: $(xdebug_mode_saved)"
		fi
		ECHO_GREEN "[13] CPU and memory limits: $(site_limits_label)"
		ECHO_GREEN "[14] Extra services: $(site_services_summary)"

		action=$(GET_USER_INPUT "select_one_of")

		case "${action:-0}" in
		0)
			return 1
			;;
		1)
			docker_restart
			;;
		2)
			docker_rebuild
			docker_restart
			;;
		3)
			git_menu
			;;
		4)
			zip_menu
			;;
		5)
			site_toggle_status
			;;
		6)
			site_clone
			;;
		7)
			site_snapshot_menu
			;;
		8)
			site_share_menu
			;;
		9)
			site_export
			;;
		10)
			if site_remove; then
				return 0
			fi
			;;
		11)
			if [[ $retry -eq 1 ]]; then
				docker_retry_install
			else
				ECHO_WARN_RED "Wrong option"
			fi
			;;
		12)
			if xdebug_supported_type; then
				site_xdebug_toggle
			else
				ECHO_WARN_RED "Wrong option"
			fi
			;;
		13)
			site_limits_menu
			;;
		14)
			site_services_menu
			;;
		*)
			ECHO_WARN_RED "Wrong option"
			;;
		esac
	done
}

# More → Xdebug: turn it on or off (sh/project/tools/xdebug/xdebug.sh). The first "on" in a
# site whose image has no Xdebug rebuilds it once, so that asks first.
site_xdebug_toggle() {
	if [[ "$(xdebug_mode_saved)" != "off" ]]; then
		xdebug_set off
		return
	fi
	if ! container_is_running "$DOCKER_CONTAINER_APP"; then
		ECHO_ERROR "Start the site first: docker-env checks its PHP for Xdebug."
		return 1
	fi
	if ! xdebug_installed; then
		ECHO_TEXT "Xdebug is not in this site's image yet. docker-env adds it to the site's Dockerfile"
		ECHO_TEXT "and rebuilds the site once (a few minutes); after that, on and off take seconds."
		ask_yes_no "Add Xdebug and turn it on?" || return 0
	fi
	xdebug_set on
}

# Asks for one limit from a numbered list; prints the choice, "none", or nothing to keep it.
# site_limits_pick <title> <current> <text function> <choice>...
site_limits_pick() {
	local title="$1" current="$2" text="$3" n i=2 item
	shift 3
	{
		EMPTY_LINE
		ECHO_CYAN "${title} (now: $("$text" "$current"))"
		ECHO_YELLOW "[0] Keep it"
		ECHO_GREEN "[1] No limit"
		for item in "$@"; do
			ECHO_GREEN "[${i}] $("$text" "$item")"
			i=$((i + 1))
		done
	} >&2
	n=$(GET_USER_INPUT "select_one_of")
	[[ "${n:-0}" == "0" ]] && return 0
	if [[ ! "$n" =~ ^[0-9]{1,3}$ ]] || ((10#$n > $# + 1)); then
		ECHO_WARN_RED "Wrong option" >&2
		return 1
	fi
	n=$((10#$n))
	((n == 0)) && return 0
	if ((n == 1)); then
		printf 'none'
	else
		n=$((n - 1))
		printf '%s' "${!n}"
	fi
}

# More → CPU and memory limits: the most each container of the site may use
# (sh/project/tools/limits/limits.sh). The same choices as the Web UI's site page → Settings.
site_limits_menu() {
	local info cpus memory item
	local -a cpu_choices=() memory_choices=() changes=()

	info=$(site_limits_info)
	while IFS= read -r item; do
		[[ -n "$item" ]] && cpu_choices+=("$item")
	done < <(jq -r '.cpuChoices[]' <<<"$info")
	while IFS= read -r item; do
		[[ -n "$item" ]] && memory_choices+=("$item")
	done < <(jq -r '.memoryChoices[]' <<<"$info")
	if ((${#memory_choices[@]} == 0)); then
		ECHO_ERROR "Docker did not answer, so its CPUs and memory are not known."
		return 1
	fi

	EMPTY_LINE
	ECHO_TEXT "The most each container of ${DOMAIN_NAME} may use, so one that runs away can not take"
	ECHO_TEXT "the whole computer. A container that needs more memory than its limit is stopped by Docker."
	cpus=$(site_limits_pick "CPU" "$(site_limits_get cpus)" site_limits_cpus_text ${cpu_choices[@]+"${cpu_choices[@]}"}) || return 1
	memory=$(site_limits_pick "Memory" "$(site_limits_get memory)" site_limits_memory_text "${memory_choices[@]}") || return 1
	[[ -n "$cpus" ]] && changes+=("cpus=${cpus}")
	[[ -n "$memory" ]] && changes+=("memory=${memory}")
	((${#changes[@]})) || return 0

	if container_is_running; then
		ask_yes_no "Apply now? The site is down for a few seconds." y || return 0
	fi
	site_limits_set "${changes[@]}"
}

# More → Extra services: turn Memcached, Meilisearch, MinIO or Adminer on or off
# (sh/project/tools/services/services.sh). The same list as the Web UI's site page → Containers.
site_services_menu() {
	local info action id
	local -a ids=()

	# shellcheck disable=SC2206 # one id per word
	ids=($SITE_SERVICES)
	while true; do
		info=$(site_services_info)
		EMPTY_LINE
		ECHO_CYAN "==== ${DOMAIN_NAME} · Extra services ===="
		ECHO_YELLOW "[0] Return"
		jq -r '.services | to_entries[] | .value as $s
			| "[\(.key + 1)] \($s.label): \(if $s.on then "on" elif $s.blocked != "" then "not here" else "off" end)  ·  \($s.about)",
				(select($s.on) | $s.connect[] | "      \(.name): \(.value)"),
				(select($s.on and $s.note != "") | "      \($s.note)")' <<<"$info"

		action=$(GET_USER_INPUT "select_one_of")
		[[ "${action:-0}" == "0" ]] && return 0
		id=$(menu_pick_key "$action" "${ids[@]}")
		if [[ -z "$id" ]]; then
			ECHO_WARN_RED "Wrong option"
			continue
		fi
		if site_services_is_on "$id"; then
			ask_yes_no "Turn $(site_services_label "$id") off?" && site_services_set "$id" off
		else
			site_services_set "$id" on
		fi
	done
}

# The first free "<name>-copy", "<name>-copy-2", ...
site_clone_suggest() {
	local name="${1}-copy" i=2
	while [[ -n "$(instances_line "$name")" ]]; do
		name="${1}-copy-${i}"
		i=$((i + 1))
	done
	printf '%s' "$name"
}

# Clone this site into a new one: the same command the Web UI runs (webui_clone.sh),
# as a fresh CLI, so the steps and the progress output are the same.
site_clone() {
	local paths suggested name what

	paths=$(webui_clone_paths "${PROJECT_TYPE:-}")
	if [[ -z "$paths" ]]; then
		ECHO_ERROR "${PROJECT_TYPE:-This} sites can not be cloned: their data is not in the site's files."
		return 1
	fi

	suggested=$(site_clone_suggest "$DOMAIN_NAME")
	name=$(GET_USER_INPUT "enter" "New site name [default '${suggested}']: " "")
	name="${name:-$suggested}"

	what="${paths//$'\n'/, }"
	[[ "$what" == "." ]] && what="the project files"
	[[ "${DB_TYPE:-0}" != "0" ]] && what="${what} and the database"
	EMPTY_LINE
	ECHO_TEXT "Copies ${what} into a new ${PROJECT_TYPE} site with the same versions."
	ECHO_TEXT "${DOMAIN_NAME} keeps running and is not changed."
	if ! ask_yes_no "Clone ${DOMAIN_NAME} into ${name}?"; then
		ECHO_YELLOW "Clone cancelled."
		return 0
	fi

	_webui_clone_cli clone "$DOMAIN_NAME" "$name"
}

# Prints the site's snapshots as a numbered list and sets SITE_SNAPSHOT_IDS (same order).
site_snapshot_print() {
	local json line
	SITE_SNAPSHOT_IDS=()
	json=$(webui_snapshot_list_json)
	while IFS= read -r line; do
		[[ -n "$line" ]] && SITE_SNAPSHOT_IDS+=("$line")
	done < <(jq -r '.snapshots[].id' <<<"$json")
	if ((${#SITE_SNAPSHOT_IDS[@]} == 0)); then
		ECHO_TEXT "No snapshots yet."
		return 0
	fi
	jq -r '.snapshots | to_entries[] | .value as $s
		| "  \(.key + 1)) \($s.name | if . == "" then $s.id else . end)  ·  \($s.created | (try (fromdateiso8601 | localtime | strftime("%Y-%m-%d %H:%M")) catch .))  ·  \($s.size / 1048576 * 10 | floor / 10) MB\(if $s.auto then "  ·  automatic" else "" end)"' <<<"$json"
}

# Picks one of the listed snapshots; prints its id, or nothing.
site_snapshot_pick() {
	local n
	n=$(GET_USER_INPUT "enter" "Snapshot number [0 to go back]: " "")
	[[ "$n" =~ ^[0-9]+$ ]] && ((n >= 1 && n <= ${#SITE_SNAPSHOT_IDS[@]})) || return 1
	printf '%s' "${SITE_SNAPSHOT_IDS[$((n - 1))]}"
}

# More → Export site: the site's files, database and versions in one file, to import on
# another computer (New site → Import). The same command the Web UI runs (webui_export.sh).
site_export() {
	if [[ -z "$(webui_clone_paths "${PROJECT_TYPE:-}")" ]]; then
		ECHO_ERROR "${PROJECT_TYPE:-This} sites can not be exported: their data is not in the site's files."
		return 1
	fi
	ECHO_TEXT "Packs ${DOMAIN_NAME}'s files, database and versions into one .docker-env.tar file,"
	ECHO_TEXT "saved in .env-core/data/exports/. Import it with New site → Import a site from a file."
	ask_yes_no "Export ${DOMAIN_NAME}?" y || return 0
	_webui_clone_cli export "$DOMAIN_NAME"
}

# More → Share link: a temporary public https address for the site (webui_share.sh).
site_share_menu() {
	local status url action

	status=$(share_status_json "$DOMAIN_NAME")
	url=$(jq -r 'select(.active) | .url' <<<"$status")

	EMPTY_LINE
	ECHO_CYAN "==== ${DOMAIN_NAME} · Share link ===="
	if [[ -n "$url" ]]; then
		ECHO_YELLOW "Shared publicly: ${url}"
		ECHO_TEXT "Anyone with this link can open the site."
		ECHO_YELLOW "[0] Return"
		ECHO_RED "[1] Stop sharing"
		action=$(GET_USER_INPUT "select_one_of")
		[[ "${action:-0}" == "1" ]] && share_stop_selected
		return 0
	fi

	ECHO_TEXT "Gives the site a temporary public https address, to show it to a client or receive webhooks."
	ECHO_TEXT "It runs a Cloudflare quick tunnel: no account, but the site's traffic goes through Cloudflare,"
	ECHO_TEXT "and anyone with the link can open the site until you stop sharing or stop the site."
	if ! share_enabled; then
		ask_yes_no "Share links are off. Turn them on (also in Web UI Settings → Share links)?" || return 0
		mkdir -p "$DIR_DATA" && printf '{\n  "enabled": true\n}\n' >"$(share_settings_file)"
	fi
	ask_yes_no "Create a public link for ${DOMAIN_NAME}?" && share_start_selected
	return 0
}

# More → Snapshots: the site's files and database saved as they are, to go back to later.
# The steps run as a fresh CLI, the same command the Web UI runs (webui_snapshots.sh).
site_snapshot_menu() {
	local action id name

	if [[ -z "$(webui_clone_paths "${PROJECT_TYPE:-}")" ]]; then
		ECHO_ERROR "${PROJECT_TYPE:-This} sites have no snapshots: their data is not in the site's files."
		return 1
	fi

	while true; do
		EMPTY_LINE
		ECHO_CYAN "==== ${DOMAIN_NAME} · Snapshots ===="
		site_snapshot_print
		EMPTY_LINE
		ECHO_YELLOW "[0] Return"
		ECHO_GREEN "[1] Take a snapshot"
		((${#SITE_SNAPSHOT_IDS[@]})) && ECHO_GREEN "[2] Restore a snapshot"
		((${#SITE_SNAPSHOT_IDS[@]})) && ECHO_RED "[3] Delete a snapshot"

		action=$(GET_USER_INPUT "select_one_of")
		case "${action:-0}" in
		0)
			return 0
			;;
		1)
			name=$(GET_USER_INPUT "enter" "Name (optional, e.g. before plugin update): " "")
			_webui_clone_cli snapshot create "$DOMAIN_NAME" "$name"
			;;
		2)
			id=$(site_snapshot_pick) || continue
			ECHO_TEXT "Replaces the site's files and database with the snapshot's."
			ECHO_TEXT "The current state is saved first, as an automatic snapshot."
			ask_yes_no "Restore ${DOMAIN_NAME} to this snapshot?" && _webui_clone_cli snapshot restore "$DOMAIN_NAME" "$id"
			;;
		3)
			id=$(site_snapshot_pick) || continue
			ask_yes_no "Delete this snapshot? It can not be undone." && _webui_clone_cli snapshot delete "$DOMAIN_NAME" "$id"
			;;
		*)
			ECHO_WARN_RED "Wrong option"
			;;
		esac
	done
}

site_toggle_status() {
	local current
	current=$(instances_get status || true)

	if [[ "$current" == "active" ]]; then
		INSTANCES_STATUS="inactive"
	elif [[ "$current" == "inactive" ]]; then
		INSTANCES_STATUS="active"
	else
		ECHO_WARN_RED "This site cannot be marked ${current:-unknown}"
		return 1
	fi

	update_file_instances
	ECHO_SUCCESS "Site is now ${INSTANCES_STATUS}"
}

site_shell() {
	if ! container_is_running; then
		ECHO_ERROR "Site is not running. Start it first."
		return 1
	fi

	ECHO_INFO "[exit] to leave the container shell"
	docker exec -it "$DOCKER_CONTAINER_APP" sh
}

site_database_menu() {
	while true; do
		EMPTY_LINE
		ECHO_CYAN "==== ${DOMAIN_NAME} · Database ===="
		ECHO_YELLOW "[0] Return to the site"
		ECHO_GREEN "[1] Import"
		ECHO_GREEN "[2] Export"
		ECHO_GREEN "[3] Search-Replace"
		ECHO_GREEN "[4] Replace project from DB"

		local action
		action=$(GET_USER_INPUT "select_one_of")

		case "${action:-0}" in
		0)
			return 0
			;;
		1)
			site_database_import || true
			;;
		2)
			database_export
			;;
		3)
			database_search_replace
			;;
		4)
			site_replace_project_from_db
			;;
		*)
			ECHO_WARN_RED "Wrong option"
			;;
		esac
	done
}

# The import drops the current database. Save it first; when that fails, go on only if the
# user says so (a broken database can not be dumped, and an import may be the way to fix it).
site_database_save_before_import() {
	database_backup_before_import && return 0
	ask_yes_no "The current database could not be saved. Import anyway and lose it?"
}

site_database_import() {
	local file saved status=0

	# Picked before the backup: with no other dump, the newest backup is imported, and that
	# must not be the one made here.
	get_db_file
	file="$DB_FILE"
	if [[ -z "$file" ]]; then
		ECHO_ERROR "No dump to import in ${PROJECT_DATABASE_DIR}"
		return 1
	fi

	site_database_save_before_import || {
		ECHO_INFO "Cancelled"
		return 1
	}
	saved="${DATABASE_SAVED_FILE:-}"

	DB_IMPORT_FILE="$file" database_import || status=$?

	if [[ -n "$saved" ]]; then
		database_backup_rotate "$PROJECT_DATABASE_DIR"
		ECHO_TEXT "The database as it was before: ${PROJECT_DATABASE_DIR}/${saved}"
	fi
	return "$status"
}

# Same steps as the old database menu, applied to the site already open.
site_replace_project_from_db() {
	if [[ ! -d "${PROJECT_DATABASE_DIR:-}" ]]; then
		ECHO_ERROR "DB directory not found: ${PROJECT_DATABASE_DIR:-}"
		return 1
	fi

	# Before the site's database name changes to the one in the dump.
	site_database_save_before_import || {
		ECHO_INFO "Cancelled"
		return 1
	}

	database_replace_project_from_db || return 1
	docker_rebuild || return 1
	docker_restart || return 1
	database_import || return 1
	database_backup_rotate "$PROJECT_DATABASE_DIR"

	case "${PROJECT_TYPE:-}" in
	wordpress | projects | bedrock | wordpress_nextjs)
		fix_permissions || true
		edit_file_wp_config_setup_beetroot
		wp_get_default_theme
		wp_composer_install
		edit_file_env_setup_beetroot
		fix_linux_watchers
		edit_file_gitignore
		;;
	esac

	ECHO_SUCCESS "Project replaced from the database dump"
}

site_remove() {

	if ! ask_yes_no "Delete ${DOMAIN_NAME}? Containers, volumes, and site files will be removed."; then
		ECHO_INFO "Cancelled"
		return 1
	fi

	docker_delete_project
	unset_variables "PROJECT_TYPE"
	return 0
}
