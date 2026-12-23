#!/bin/bash

# CPU and memory limits per site (sh/project/tools/limits/limits.sh).
# In a subshell where Docker is stubbed: the stubs must not reach the tests after this one.
# SC2329: the stubs are called by the code under test.
# shellcheck disable=SC2329

unit_source "project/docker/docker_helpers.sh"
unit_source "project/tools/limits/limits.sh"

lim_saved_data="$DIR_DATA"
DIR_DATA="$UNIT_TMP/limits data"
DOMAIN_NAME="blog"
PROJECT_ROOT_DIR="$UNIT_TMP/limits site"
PROJECT_DOCKER_DIR="$PROJECT_ROOT_DIR/docker"
mkdir -p "$PROJECT_DOCKER_DIR"
: >"$PROJECT_DOCKER_DIR/docker-compose.yml"

# --- Saved limits ---
assert_eq "" "$(site_limits_get cpus)" "no file: no CPU limit"
assert_eq "off" "$(site_limits_label)" "no file: off"
site_limits_save 0.5 2g
assert_eq "0.5" "$(site_limits_get cpus)" "CPU limit saved"
assert_eq "2g" "$(site_limits_get memory)" "memory limit saved"
assert_eq "0.5 CPU, 2 GB" "$(site_limits_label)" "both in the label"
site_limits_save "" 512m
assert_eq "" "$(site_limits_get cpus)" "CPU limit removed"
assert_eq "512 MB" "$(site_limits_label)" "only memory in the label"
site_limits_save "" ""
assert_false "no limits, no file" test -e "$DIR_DATA/limits/blog.json"
assert_false "a name with a slash is refused" site_limits_file json "../blog"

# --- The extra compose file ---
lim_config='{"services":{
	"app":{"image":"a"},
	"own":{"image":"b","mem_limit":"1073741824"},
	"deploy":{"image":"c","deploy":{"resources":{"limits":{"memory":"314572800"}}}},
	"both":{"image":"d","cpus":1,"mem_limit":"1073741824"}}}'
lim_out=$(site_limits_compose_json "$lim_config" 2 2g 8)
assert_eq '{"cpus":2,"mem_limit":"2g","memswap_limit":"2g"}' "$(jq -c '.services.app' <<<"$lim_out")" "a plain service gets both limits, and no swap on top"
assert_eq '{"cpus":2}' "$(jq -c '.services.own' <<<"$lim_out")" "its own memory limit is kept"
assert_eq '{"deploy":{"resources":{"limits":{"cpus":"2"}}}}' "$(jq -c '.services.deploy' <<<"$lim_out")" "deploy limits are added in the deploy form"
assert_eq "null" "$(jq -c '.services.both' <<<"$lim_out")" "a service with its own limits is left out"
assert_eq '{"mem_limit":"2g","memswap_limit":"2g"}' "$(site_limits_compose_json "$lim_config" 6 2g 4 | jq -c '.services.app')" "more CPUs than Docker has: left out"
assert_eq "" "$(site_limits_compose_json '{"services":{"a":{"cpus":1}}}' 2 "" 8)" "nothing to add: no file"

# --- docker compose up gets it, other commands do not ---
lim_saved_compose="${DOCKER_COMPOSE_CMD:-}"
DOCKER_COMPOSE_CMD="lim_compose"
LIM_CALLS="$UNIT_TMP/limits-calls"
lim_calls() (
	docker() { [[ "$1" == "info" ]] && echo "8 8392994816"; }
	lim_compose() {
		[[ "$*" == *"config --format json" ]] && { printf '%s' "$lim_config"; return 0; }
		shift 2
		printf '[%s]' "$@" >>"$LIM_CALLS"
	}
	: >"$LIM_CALLS"
	docker_compose_runner "$@"
	cat "$LIM_CALLS"
)
assert_eq "[up][-d]" "$(lim_calls "up -d")" "no limits: compose finds its files itself"
site_limits_save 2 2g
lim_base="[-f][$PROJECT_DOCKER_DIR/docker-compose.yml]"
lim_extra="[-f][$DIR_DATA/limits/blog.compose.yml]"
assert_eq "${lim_base}${lim_extra}[up][-d]" "$(lim_calls "up -d")" "up gets the site's file and the limits, spaces in paths kept"
assert_eq "[restart]" "$(lim_calls "restart")" "restart makes no containers: nothing added"
: >"$PROJECT_DOCKER_DIR/docker-compose.override.yml"
assert_eq "${lim_base}[-f][$PROJECT_DOCKER_DIR/docker-compose.override.yml]${lim_extra}[up][-d]" "$(lim_calls "up -d")" "the user's override file is still read"
mkdir -p "$UNIT_TMP/limits nginx"
assert_eq "[up][-d]" "$(lim_calls "up -d" "$UNIT_TMP/limits nginx")" "another folder gets no limits of the selected site"
printf 'COMPOSE_FILE=a.yml:b.yml\n' >"$PROJECT_DOCKER_DIR/.env"
assert_eq "[up][-d]" "$(lim_calls "up -d" 2>/dev/null)" "COMPOSE_FILE in .env: the site's own choice stays"
rm -f "$PROJECT_DOCKER_DIR/.env"

# --- Changing them ---
# lim_set <up exit codes, one per call> <args>...: what ran, then the exit code
lim_set() (
	codes="$1"
	shift
	: >"$LIM_CALLS"
	docker() { [[ "$1" == "info" ]] && echo "8 8392994816"; }
	container_is_running() { return 0; }
	docker_wait_wp_copied() { return 0; }
	docker_compose_output() { [[ "$1" == *running ]] && printf 'app\ndb\n' || printf 'mail\n'; }
	docker_compose_runner() {
		echo "$1" >>"$LIM_CALLS"
		local code="${codes%% *}"
		codes="${codes#* }"
		return "$code"
	}
	site_limits_set "$@" >/dev/null 2>&1
	echo "exit $?" >>"$LIM_CALLS"
	tr '\n' '|' <"$LIM_CALLS"
)
assert_eq "up -d --no-deps app db|up --no-start --no-deps mail|exit 0|" "$(lim_set "0 0" memory=4g)" "running ones are made again, stopped ones stay stopped"
assert_eq "2 CPUs, 4 GB" "$(site_limits_label)" "a limit that is not named stays"
assert_eq "exit 0|" "$(lim_set "0 0" cpus=2 memory=4g)" "the same limits: nothing runs"
assert_eq "up -d --no-deps app db|up -d --no-deps app db|up --no-start --no-deps mail|exit 1|" "$(lim_set "1 0 0" memory=1g)" "a failed start puts the old limits back"
assert_eq "2 CPUs, 4 GB" "$(site_limits_label)" "the old limits are saved again"
for lim_bad in cpus=9 cpus=0 cpus=two memory=16g memory=64m memory=2x memory= disk=1g; do
	assert_eq "exit 1|" "$(lim_set "0 0" "$lim_bad")" "refused: ${lim_bad}"
done
lim_set "0 0" cpus=none memory=none >/dev/null
assert_eq "off" "$(site_limits_label)" "none removes both"
assert_false "the made compose file goes too" test -e "$DIR_DATA/limits/blog.compose.yml"

# --- Choices: only what Docker has ---
lim_info=$(docker() { echo "4 8392994816"; }; site_limits_info)
assert_eq '["0.5","1","2","3"]' "$(jq -c '.cpuChoices' <<<"$lim_info")" "CPU choices below Docker's"
assert_eq '["512m","1g","2g","3g","4g","6g"]' "$(jq -c '.memoryChoices' <<<"$lim_info")" "memory choices below Docker's"

unset -f lim_calls lim_set
DOCKER_COMPOSE_CMD="$lim_saved_compose"
DIR_DATA="$lim_saved_data"
unset DOMAIN_NAME PROJECT_ROOT_DIR PROJECT_DOCKER_DIR lim_config lim_out lim_info lim_bad lim_base lim_extra LIM_CALLS
