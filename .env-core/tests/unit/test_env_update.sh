#!/bin/bash

unit_source "system/updates/env_update.sh"

envupd_saved_env_dir="$ENV_DIR"
envupd_git() { git -c user.email=test@example.test -c user.name=test -c init.defaultBranch=master "$@"; }

# Upstream "GitHub" repo and a checkout of it that plays ENV_DIR.
envupd_up="$UNIT_TMP/envupd-upstream"
envupd_env="$UNIT_TMP/envupd-env"
mkdir -p "$envupd_up"
envupd_git -C "$envupd_up" init -q
printf 'export CORE_VERSION=1.0.0\n' >"$envupd_up/setup.sh"
envupd_git -C "$envupd_up" add setup.sh
envupd_git -C "$envupd_up" commit -qm "ADD | first"
envupd_git clone -q "$envupd_up" "$envupd_env"
mkdir -p "$envupd_env/.env-core/webui" "$envupd_env/.env-core/data"
# The new version's CLI, as the update calls it for migrations.
printf '#!/bin/bash\necho "$*" >>"%s/.env-core/data/migrate.calls"\n' "$envupd_env" >"$envupd_env/.env-core/webui/webui_cli.sh"
printf '.env-core/\n' >>"$envupd_env/.git/info/exclude"

export ENV_DIR="$envupd_env"
export ENV_UPDATE_REMOTE="$envupd_up"
export ENV_UPDATE_FILE="$UNIT_TMP/envupd-status.json"
# Stubs; the real functions come back at the end.
envupd_saved_funcs=$(declare -f updates_repo_slug webui_is_dev save_settings 2>/dev/null || true)
updates_repo_slug() { printf 'example/docker-env'; }
webui_is_dev() { return 0; }
save_settings() { printf '%s\n' "$@" >>"$UNIT_TMP/envupd-settings"; }

envupd_status() { env_update_check >/dev/null; jq -r "$1" "$ENV_UPDATE_FILE"; }

assert_eq "false Already up to date." "$(envupd_status '"\(.canUpdate) \(.reason)"')" "nothing new upstream"

# Two new commits upstream, the second bumps the version.
printf 'notes\n' >"$envupd_up/NOTES"
envupd_git -C "$envupd_up" add NOTES
envupd_git -C "$envupd_up" commit -qm "FIX | a fix"
printf 'export CORE_VERSION=1.1.0\n' >"$envupd_up/setup.sh"
envupd_git -C "$envupd_up" commit -qam "ADD | a feature"

assert_eq "true 2 0 1.0.0 1.1.0" "$(envupd_status '"\(.canUpdate) \(.behind) \(.ahead) \(.current) \(.latest)"')" "update found"
assert_eq "ADD | a feature,FIX | a fix" "$(jq -r '[.commits[].subject] | join(",")' "$ENV_UPDATE_FILE")" "new commits, newest first"
assert_eq "{}" "$(jq -c '.release' "$ENV_UPDATE_FILE")" "no GitHub release lookup for a custom remote"

# Refused: uncommitted change, another branch.
printf 'export CORE_VERSION=1.0.0 # local\n' >"$envupd_env/setup.sh"
assert_eq "false This checkout has uncommitted changes." "$(envupd_status '"\(.canUpdate) \(.reason)"')" "uncommitted change blocks it"
assert_false "apply refuses with uncommitted changes" env_update_apply
assert_eq "1.0.0 # local" "$(cut -d= -f2 "$envupd_env/setup.sh")" "local change kept"
envupd_git -C "$envupd_env" checkout -q -- setup.sh

envupd_git -C "$envupd_env" checkout -qb feature
assert_eq "This checkout is on branch feature. Updates from the Web UI only follow master." \
	"$(envupd_status '.reason')" "another branch blocks it"
envupd_git -C "$envupd_env" checkout -q master

# Update.
envupd_out=$(env_update_apply 2>&1)
assert_eq "0" "$?" "apply succeeds"
assert_eq "$(envupd_git -C "$envupd_up" rev-parse HEAD)" "$(envupd_git -C "$envupd_env" rev-parse HEAD)" "checkout fast-forwarded to master"
assert_eq "update migrate" "$(cat "$envupd_env/.env-core/data/migrate.calls")" "new version runs its migrations"
assert_eq "ENV_VERSION=$(envupd_git -C "$envupd_up" rev-parse HEAD)" "$(tail -n 1 "$UNIT_TMP/envupd-settings")" "terminal version saved"
assert_eq "dev" "$(printf '%s\n' "$envupd_out" | sed -n 's/^ENV_UPDATE_RESULT://p' | jq -r '.restart')" "develop mode: no rebuild"
assert_eq "false Already up to date. 1.1.0" "$(jq -r '"\(.canUpdate) \(.reason) \(.current)"' "$ENV_UPDATE_FILE")" "status refreshed after the update"
assert_false "lock released" test -d "$envupd_env/.env-core/data/env-update.lock"

# A local commit master does not have.
printf 'mine\n' >"$envupd_env/MINE"
envupd_git -C "$envupd_env" add MINE
envupd_git -C "$envupd_env" commit -qm "local"
assert_eq "This checkout has 1 commit(s) that master does not have." "$(envupd_status '.reason')" "local commit blocks it"

unset ENV_UPDATE_REMOTE ENV_UPDATE_FILE
unset -f updates_repo_slug webui_is_dev save_settings
[[ -n "$envupd_saved_funcs" ]] && eval "$envupd_saved_funcs"
export ENV_DIR="$envupd_saved_env_dir"
