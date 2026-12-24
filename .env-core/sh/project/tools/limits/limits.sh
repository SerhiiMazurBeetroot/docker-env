#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# CPU and memory limits per site: the most each container of the site may use, so one that
# runs away can not take the whole computer. Docker limits containers, not Compose projects,
# so the same limit goes to every container of the site.
#
#   data/limits/<domain>.json          what was picked: {"cpus": "2", "memory": "2g"}
#   data/limits/<domain>.compose.yml   made from it before each "up", one entry per service
#
# docker_compose_runner adds the second file to every "up" of the site (start, rebuild,
# version change, Xdebug), so the limits stay when containers are made again. The site's own
# compose files and .env are never changed: its docker-compose.override.yml may be the
# user's, and a local Next.js site's .env is written again at each start.

SITE_LIMITS_CPU_CHOICES='[0.5, 1, 2, 3, 4, 6, 8, 12, 16]'
SITE_LIMITS_MEMORY_CHOICES='["512m", "1g", "2g", "3g", "4g", "6g", "8g", "12g", "16g"]'
# Below this, databases and Node.js do not even start.
SITE_LIMITS_MIN_MEMORY='256m'

# "2g" → bytes.
SITE_LIMITS_JQ='def bytes: (.[:-1] | tonumber) * (if endswith("g") then 1073741824 else 1048576 end);'

# site_limits_file <json | compose.yml> [domain]
site_limits_file() {
	local kind="$1" domain="${2:-${DOMAIN_NAME:-}}"
	[[ "$domain" =~ ^[A-Za-z0-9][A-Za-z0-9._-]*$ && -n "${DIR_DATA:-}" ]] || return 1
	printf '%s/limits/%s.%s' "$DIR_DATA" "$domain" "$kind"
}

# site_limits_get <cpus | memory> [domain]: the saved limit, or nothing for no limit.
site_limits_get() {
	local file
	file=$(site_limits_file json "${2:-}") || return 0
	[[ -f "$file" ]] || return 0
	jq -r --arg k "$1" '.[$k] // empty' "$file" 2>/dev/null || true
}

# site_limits_save <cpus> <memory>: empty means no limit; both empty removes the files.
site_limits_save() {
	local cpus="${1:-}" memory="${2:-}" file
	file=$(site_limits_file json) || return 1
	if [[ -z "$cpus" && -z "$memory" ]]; then
		site_limits_remove
		return
	fi
	mkdir -p "${file%/*}" || return 1
	jq -n --arg cpus "$cpus" --arg memory "$memory" \
		'{cpus: $cpus, memory: $memory} | with_entries(select(.value != ""))' >"$file"
}

site_limits_remove() {
	local json compose
	json=$(site_limits_file json "${1:-}") || return 0
	compose=$(site_limits_file compose.yml "${1:-}") || return 0
	rm -f "$json" "$compose"
}

# "2 CPUs, 4 GB", "4 GB" or "off", for the terminal.
site_limits_label() {
	local cpus memory out=""
	cpus=$(site_limits_get cpus)
	memory=$(site_limits_get memory)
	[[ -n "$cpus" ]] && out=$(site_limits_cpus_text "$cpus")
	[[ -n "$memory" ]] && out="${out:+${out}, }$(site_limits_memory_text "$memory")"
	printf '%s' "${out:-off}"
}

site_limits_cpus_text() {
	case "${1:-}" in
	"") printf 'no limit' ;;
	1 | 0.*) printf '%s CPU' "$1" ;;
	*) printf '%s CPUs' "$1" ;;
	esac
}

site_limits_memory_text() {
	case "${1:-}" in
	"") printf 'no limit' ;;
	*g) printf '%s GB' "${1%g}" ;;
	*) printf '%s MB' "${1%m}" ;;
	esac
}

# "<CPUs> <bytes of memory>" that Docker can use.
site_limits_docker() {
	docker info --format '{{.NCPU}} {{.MemTotal}}' 2>/dev/null
}

# The compose files Docker Compose would read in DIR by itself, one per line. Naming a file
# with -f turns that search off, so the site's own files have to be named too.
site_limits_base_files() {
	local dir="$1" name found=0
	for name in compose.yaml compose.yml docker-compose.yml docker-compose.yaml; do
		[[ -f "$dir/$name" ]] || continue
		printf '%s\n' "$dir/$name"
		found=1
		break
	done
	((found)) || return 1
	for name in compose.override.yml compose.override.yaml docker-compose.override.yml docker-compose.override.yaml; do
		[[ -f "$dir/$name" ]] || continue
		printf '%s\n' "$dir/$name"
		break
	done
}

# The site picks its compose files itself (COMPOSE_FILE in .env): docker-env does not add
# one more to them.
site_limits_own_compose_file() {
	grep -qE '^[[:space:]]*(export[[:space:]]+)?COMPOSE_FILE=' "${1}/.env" 2>/dev/null
}

# site_limits_compose_json <compose config JSON> <cpus> <memory> <CPUs Docker has>
# The extra compose file. A limit a service already sets in the site's compose file is kept.
# Compose refuses a service that mixes cpus / mem_limit with deploy.resources.limits, so each
# gets the form it already uses. mem_limit alone would allow as much swap again: with
# memswap_limit the same, 2 GB means 2 GB. Docker refuses more CPUs than it has, so such a
# limit (Docker was given fewer CPUs later) is left out. Prints nothing when nothing is left.
site_limits_compose_json() {
	jq -c --arg cpus "${2:-}" --arg memory "${3:-}" --arg ncpu "${4:-}" '
		($cpus | if . == "" then null else tonumber end) as $c
		| (if $c != null and $ncpu != "" and $c > ($ncpu | tonumber) then null else $c end) as $c
		| (.services // {}) | map_values(
			(.deploy.resources.limits // {}) as $own
			| ($c != null and .cpus == null and .cpu_quota == null and $own.cpus == null) as $setCpus
			| ($memory != "" and .mem_limit == null and $own.memory == null) as $setMemory
			| if ($own | length) > 0 then
				((if $setCpus then {cpus: ($c | tostring)} else {} end)
					+ (if $setMemory then {memory: $memory} else {} end)) as $limits
				| if ($limits | length) > 0 then {deploy: {resources: {limits: $limits}}} else {} end
			else
				(if $setCpus then {cpus: $c} else {} end)
					+ (if $setMemory then {mem_limit: $memory, memswap_limit: $memory} else {} end)
			end)
		| with_entries(select(.value | length > 0))
		| if length > 0 then {services: .} else empty end
	' <<<"$1"
}

# The -f arguments for "docker compose up" in DIR, one per line. Nothing for a site without
# limits, or for another folder (the Nginx stack) while a site is selected. Messages go to
# stderr: stdout is the arguments.
site_limits_compose_args() {
	local dir="${1:-}" file cpus memory config docker content base services=""

	[[ -n "${PROJECT_ROOT_DIR:-}" && "${dir}/" == "${PROJECT_ROOT_DIR}/"* ]] || return 0
	file=$(site_limits_file json) || return 0
	[[ -f "$file" ]] || return 0
	cpus=$(site_limits_get cpus)
	memory=$(site_limits_get memory)
	[[ -n "$cpus" || -n "$memory" ]] || return 0

	if site_limits_own_compose_file "$dir"; then
		ECHO_WARN_YELLOW "The site's .env sets COMPOSE_FILE, so its CPU and memory limits are not used." >&2
		return 0
	fi
	base=$(site_limits_base_files "$dir") || return 0
	# A compose file that can not be read: "up" itself says what is wrong with it.
	config=$(docker_compose_output "config --format json" "$dir" 2>/dev/null) || return 0
	docker=$(site_limits_docker) || docker=""
	content=$(site_limits_compose_json "$config" "$cpus" "$memory" "${docker%% *}") || content=""
	[[ -n "$content" ]] || return 0

	file=$(site_limits_file compose.yml)
	if [[ "$(cat "$file" 2>/dev/null)" != "$content" ]] && ! printf '%s\n' "$content" 2>/dev/null >"$file"; then
		ECHO_WARN_YELLOW "Could not write ${file}, so the site's CPU and memory limits are not used." >&2
		return 0
	fi

	declare -F site_services_compose_file >/dev/null && services=$(site_services_compose_file "$dir")
	printf '%s\n' "$base" ${services:+"$services"} "$file" | while IFS= read -r file; do
		printf '%s\n' -f "$file"
	done
}

# site_limits_check <cpus> <memory>: empty is no limit.
site_limits_check() {
	local cpus="$1" memory="$2" docker ncpu total

	if [[ -n "$cpus" && ! "$cpus" =~ ^[0-9]{1,3}(\.[0-9]{1,2})?$ ]]; then
		ECHO_ERROR "CPUs must be a number such as 2 or 0.5, or none"
		return 1
	fi
	if [[ -n "$memory" && ! "$memory" =~ ^[0-9]{1,6}[mg]$ ]]; then
		ECHO_ERROR "Memory must be a size such as 512m or 2g, or none"
		return 1
	fi

	docker=$(site_limits_docker) || docker=""
	ncpu="${docker%% *}"
	total="${docker##* }"
	if [[ ! "$ncpu" =~ ^[0-9]+$ || ! "$total" =~ ^[0-9]+$ ]]; then
		ECHO_ERROR "Docker did not answer, so the limits can not be checked"
		return 1
	fi
	if [[ -n "$cpus" ]] && ! jq -ne --argjson n "$ncpu" --arg v "$cpus" '($v | tonumber) >= 0.1 and ($v | tonumber) <= $n' >/dev/null; then
		ECHO_ERROR "Docker has ${ncpu} CPUs here: pick from 0.1 to ${ncpu}"
		return 1
	fi
	if [[ -n "$memory" ]] && ! jq -ne --arg v "$memory" --arg min "$SITE_LIMITS_MIN_MEMORY" \
		"$SITE_LIMITS_JQ"' ($v | bytes) >= ($min | bytes)' >/dev/null; then
		ECHO_ERROR "A container needs at least $(site_limits_memory_text "$SITE_LIMITS_MIN_MEMORY") of memory"
		return 1
	fi
	if [[ -n "$memory" ]] && ! jq -ne --argjson n "$total" --arg v "$memory" "$SITE_LIMITS_JQ"' ($v | bytes) <= $n' >/dev/null; then
		ECHO_ERROR "$(site_limits_memory_text "$memory") is more memory than Docker has here"
		return 1
	fi
}

# Makes the site's containers again with the saved limits: the running ones go on running,
# and one stopped by hand stays stopped. No rebuild, and volumes are kept.
site_limits_apply() {
	local running stopped

	running=$(docker_compose_output "ps --services --status running" 2>/dev/null) || running=""
	stopped=$(docker_compose_output "ps -a --services --status exited" 2>/dev/null) || stopped=""
	if [[ -n "$running" ]]; then
		docker_compose_runner "up -d --no-deps ${running//$'\n'/ }" || return 1
	fi
	if [[ -n "$stopped" ]]; then
		docker_compose_runner "up --no-start --no-deps ${stopped//$'\n'/ }" || return 1
	fi
}

# site_limits_set [cpus=<n | none>] [memory=<512m | 2g | none>] for the selected site. A limit
# that is not named stays as it is. When the containers do not start with the new limits, the
# old ones are put back.
site_limits_set() {
	local pair old_cpus old_memory cpus memory

	old_cpus=$(site_limits_get cpus)
	old_memory=$(site_limits_get memory)
	cpus="$old_cpus"
	memory="$old_memory"

	(($#)) || {
		ECHO_ERROR "Use: cpus=<number | none> memory=<size | none>"
		return 1
	}
	for pair in "$@"; do
		case "$pair" in
		cpus=none) cpus="" ;;
		memory=none) memory="" ;;
		cpus=?*) cpus="${pair#*=}" ;;
		memory=?*) memory="${pair#*=}" ;;
		*)
			ECHO_ERROR "Unknown limit: ${pair}"
			return 1
			;;
		esac
	done

	if [[ "$cpus" == "$old_cpus" && "$memory" == "$old_memory" ]]; then
		ECHO_YELLOW "Nothing to change: ${DOMAIN_NAME} already has these limits."
		return 0
	fi
	site_limits_check "$cpus" "$memory" || return 1
	if [[ -n "$cpus$memory" ]] && site_limits_own_compose_file "${PROJECT_DOCKER_DIR:-}"; then
		ECHO_ERROR "This site's .env sets COMPOSE_FILE: set its limits in the site's own compose files."
		return 1
	fi
	# Made again during the first copy, the container would keep half a WordPress.
	if container_is_running; then
		docker_wait_wp_copied || return 1
	fi

	site_limits_save "$cpus" "$memory" || {
		ECHO_ERROR "Could not save the limits"
		return 1
	}
	ECHO_YELLOW "Limits for each container of ${DOMAIN_NAME}: CPU $(site_limits_cpus_text "$cpus"), memory $(site_limits_memory_text "$memory")"

	if ! site_limits_apply; then
		ECHO_ERROR "The containers did not start with these limits. Putting the old ones back..."
		site_limits_save "$old_cpus" "$old_memory" || true
		site_limits_apply || ECHO_ERROR "The site did not start again. Check its logs in Dozzle."
		return 1
	fi
	ECHO_SUCCESS "Limits saved for ${DOMAIN_NAME}"
}

# JSON for the Web UI, also the choices of the terminal menu: only what Docker has. All of
# Docker's CPUs is the same as no limit, so it is not a choice.
site_limits_info() {
	local docker ncpu total
	docker=$(site_limits_docker) || docker=""
	ncpu="${docker%% *}"
	total="${docker##* }"
	[[ "$ncpu" =~ ^[0-9]+$ ]] || ncpu=0
	[[ "$total" =~ ^[0-9]+$ ]] || total=0
	jq -nc --arg cpus "$(site_limits_get cpus)" --arg memory "$(site_limits_get memory)" \
		--argjson ncpu "$ncpu" --argjson total "$total" \
		--argjson cpuChoices "$SITE_LIMITS_CPU_CHOICES" --argjson memoryChoices "$SITE_LIMITS_MEMORY_CHOICES" \
		"$SITE_LIMITS_JQ"'
		{ok: true, cpus: $cpus, memory: $memory, docker: {cpus: $ncpu, memory: $total},
		 cpuChoices: [$cpuChoices[] | select(. < $ncpu) | tostring],
		 memoryChoices: [$memoryChoices[] | select(bytes < $total)]}'
}
