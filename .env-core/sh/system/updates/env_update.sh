#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# docker-env updates from the Web UI (`webui_cli.sh update status|apply|migrate`).
# The terminal keeps its own update (Settings → ENV_UPDATES); this one is safer:
#   - it only fast-forwards master, and refuses when the checkout is on another branch,
#     has uncommitted changes, or has commits master does not have;
#   - it fetches over public HTTPS, so it works in the Web UI container (no SSH keys)
#     and leaves the checkout's remotes alone;
#   - git runs as the owner of the checkout, so nothing in .git ends up owned by root.
# Status goes to .env-core/data/env-update.json; the Web UI reads it.

ENV_UPDATE_BRANCH_DEFAULT="master"

env_update_file() {
	printf '%s' "${ENV_UPDATE_FILE:-${ENV_DIR}/.env-core/data/env-update.json}"
}

env_update_log_file() {
	printf '%s' "${ENV_DIR}/.env-core/data/env-update.log"
}

env_update_branch() {
	printf '%s' "${ENV_UPDATE_BRANCH:-$ENV_UPDATE_BRANCH_DEFAULT}"
}

# Where master is fetched from. ENV_UPDATE_REMOTE overrides it (tests, forks).
env_update_remote_url() {
	local slug
	if [[ -n "${ENV_UPDATE_REMOTE:-}" ]]; then
		printf '%s' "$ENV_UPDATE_REMOTE"
		return 0
	fi
	slug=$(updates_repo_slug)
	[[ -n "$slug" ]] || return 1
	printf 'https://github.com/%s.git' "$slug"
}

# uid:gid of the checkout's .git folder.
_env_update_owner() {
	stat -c '%u:%g' "${ENV_DIR}/.git" 2>/dev/null || stat -f '%u:%g' "${ENV_DIR}/.git" 2>/dev/null || true
}

# git in ENV_DIR. Run as root (the Web UI container), it switches to the checkout's
# owner, so new files in .git keep the user's ownership on Linux hosts.
env_update_git() {
	local owner uid
	owner=$(_env_update_owner)
	uid="${owner%%:*}"
	if [[ "$(id -u)" == "0" && -n "$uid" && "$uid" != "0" ]] && command -v setpriv >/dev/null 2>&1; then
		HOME=/tmp setpriv --reuid="$uid" --regid="${owner##*:}" --clear-groups \
			git -c safe.directory="$ENV_DIR" -C "$ENV_DIR" "$@"
	else
		git -c safe.directory="$ENV_DIR" -C "$ENV_DIR" "$@"
	fi
}

# CORE_VERSION from a setup.sh text on stdin.
_env_update_version_from() {
	grep -m1 '^export CORE_VERSION=' | cut -d= -f2 | tr -d "\"' \r"
}

# Latest GitHub release as JSON ({tag, url, date, summary}), or {} when unknown.
# summary: the first sentence of the notes (headings, images and tables skipped).
env_update_release_json() {
	local slug body
	slug=$(updates_repo_slug)
	[[ -n "$slug" && -z "${ENV_UPDATE_REMOTE:-}" ]] || {
		printf '{}'
		return 0
	}
	body=$(curl -fsS --max-time 15 -H 'Accept: application/vnd.github+json' \
		"https://api.github.com/repos/${slug}/releases/latest" 2>/dev/null) || {
		printf '{}'
		return 0
	}
	printf '%s' "$body" | jq -c '
		def summary:
			(. // "") | split("\n") | map(gsub("\r"; ""))
			| map(select(test("^\\s*$") or test("^\\s*(#|!\\[|\\||>|---|<)") | not))
			| (.[0] // "")
			| gsub("\\*\\*|__|`"; "")
			| gsub("\\[(?<t>[^\\]]*)\\]\\([^)]*\\)"; "\(.t)")
			| sub("^\\s*[-*]\\s+"; "")
			| (capture("^(?<s>.*?[.!?])(\\s|$)").s // .)
			| if length > 160 then .[0:157] + "…" else . end;
		{tag: ((.tag_name // "") | sub("^v"; "")), url: (.html_url // ""), date: (.published_at // ""), summary: (.body | summary)}
	' 2>/dev/null || printf '{}'
}

# Fetch master and write the status file. Prints the status JSON.
env_update_check() {
	local file url branch current head upstream="" behind=0 ahead=0 dirty=false
	local latest="" commits='[]' release error="" reason=""

	file=$(env_update_file)
	branch=$(env_update_branch)
	current=$(_env_update_version_from <"${ENV_DIR}/setup.sh" 2>/dev/null)

	if ! head=$(env_update_git rev-parse HEAD 2>/dev/null); then
		error="This docker-env folder is not a git checkout, so it can not be updated here."
	fi
	local on
	on=$(env_update_git rev-parse --abbrev-ref HEAD 2>/dev/null || true)
	if [[ -n "$(env_update_git status --porcelain --untracked-files=no 2>/dev/null | head -n 1)" ]]; then
		dirty=true
	fi

	if [[ -z "$error" ]]; then
		if ! url=$(env_update_remote_url); then
			error="No GitHub repository found for this checkout."
		elif env_update_git fetch --quiet --no-tags "$url" "$branch" >/dev/null 2>&1 &&
			upstream=$(env_update_git rev-parse FETCH_HEAD 2>/dev/null); then
			behind=$(env_update_git rev-list --count "HEAD..${upstream}" 2>/dev/null || echo 0)
			ahead=$(env_update_git rev-list --count "${upstream}..HEAD" 2>/dev/null || echo 0)
			latest=$(env_update_git show "${upstream}:setup.sh" 2>/dev/null | _env_update_version_from)
			commits=$(env_update_git log --format='%h%x09%cI%x09%s' -n 50 "HEAD..${upstream}" 2>/dev/null |
				jq -Rsc 'split("\n") | map(select(length > 0) | split("\t") | {hash: .[0], date: .[1], subject: (.[2:] | join("\t"))})')
		else
			error="Could not reach GitHub to check for updates."
		fi
	fi

	if [[ -n "$error" ]]; then
		reason="$error"
	elif [[ "$on" != "$branch" ]]; then
		reason="This checkout is on branch ${on}. Updates from the Web UI only follow ${branch}."
	elif [[ "$ahead" -gt 0 ]]; then
		reason="This checkout has ${ahead} commit(s) that ${branch} does not have."
	elif [[ "$dirty" == "true" ]]; then
		reason="This checkout has uncommitted changes."
	elif [[ "$behind" -eq 0 ]]; then
		reason="Already up to date."
	fi

	release=$(env_update_release_json)

	mkdir -p "$(dirname "$file")"
	jq -n \
		--arg checkedAt "$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
		--arg current "${current:-}" \
		--arg latest "${latest:-}" \
		--arg branch "${on:-}" \
		--arg upstreamBranch "$branch" \
		--arg head "${head:-}" \
		--arg upstream "$upstream" \
		--argjson behind "${behind:-0}" \
		--argjson ahead "${ahead:-0}" \
		--argjson dirty "$dirty" \
		--argjson commits "${commits:-[]}" \
		--argjson release "$release" \
		--arg error "$error" \
		--arg reason "$reason" \
		--arg repo "$(updates_repo_slug)" \
		'{checkedAt: $checkedAt, current: $current, latest: $latest, branch: $branch,
		  upstreamBranch: $upstreamBranch, head: $head, upstream: $upstream,
		  behind: $behind, ahead: $ahead, dirty: $dirty, commits: $commits,
		  release: $release, repo: $repo, error: $error,
		  canUpdate: ($reason == ""), reason: $reason}' >"${file}.tmp.$$" &&
		mv "${file}.tmp.$$" "$file"
	cat "$file"
}

_env_update_lock_dir() {
	printf '%s' "${ENV_DIR}/.env-core/data/env-update.lock"
}

# One update at a time. A lock older than 15 minutes is left over from a crash.
_env_update_lock() {
	local dir
	dir=$(_env_update_lock_dir)
	if [[ -d "$dir" ]] && [[ -n "$(find "$dir" -maxdepth 0 -mmin +15 2>/dev/null)" ]]; then
		rmdir "$dir" 2>/dev/null || true
	fi
	mkdir "$dir" 2>/dev/null
}

_env_update_unlock() {
	rmdir "$(_env_update_lock_dir)" 2>/dev/null || true
}

# Fast-forward to master, run the migrations of the new version, then restart the Web UI.
# The last line is ENV_UPDATE_RESULT:{...} for the Web UI.
env_update_apply() {
	local status old new restart="none"

	if ! _env_update_lock; then
		ECHO_ERROR "An update is already running."
		return 1
	fi

	ECHO_TEXT "Checking for updates..."
	status=$(env_update_check) || true
	if [[ "$(printf '%s' "$status" | jq -r '.canUpdate // false')" != "true" ]]; then
		ECHO_ERROR "$(printf '%s' "$status" | jq -r '.reason // "Can not update."')"
		_env_update_unlock
		return 1
	fi

	old=$(env_update_git rev-parse HEAD)
	ECHO_TEXT "Updating $(printf '%s' "$status" | jq -r '.current') → $(printf '%s' "$status" | jq -r '.latest')..."
	if ! env_update_git merge --ff-only --quiet FETCH_HEAD; then
		ECHO_ERROR "git could not fast-forward this checkout. Nothing was changed."
		_env_update_unlock
		return 1
	fi
	new=$(env_update_git rev-parse HEAD)
	ECHO_SUCCESS "Code updated (${old:0:7} → ${new:0:7})."

	# The scripts loaded in this shell are the old ones: the new version migrates itself.
	ECHO_TEXT "Running migrations..."
	if ! bash "${ENV_DIR}/.env-core/webui/webui_cli.sh" update migrate; then
		ECHO_WARN_YELLOW "Migrations reported a problem. Open docker-env in the terminal once to finish them."
	fi

	# The terminal's own check compares this with the latest master commit.
	save_settings "ENV_VERSION=${new}" || true
	env_update_check >/dev/null || true

	if webui_is_dev; then
		restart="dev"
		ECHO_TEXT "Web UI develop mode: the dev server loads the new code by itself."
	elif env_update_restart_webui; then
		restart="rebuild"
		ECHO_TEXT "Rebuilding the Web UI. This page reconnects when it is back."
	else
		ECHO_WARN_YELLOW "Could not restart the Web UI. Rebuild it from the terminal: System → Web UI → Rebuild."
	fi

	_env_update_unlock
	printf 'ENV_UPDATE_RESULT:%s\n' "$(jq -nc --arg from "$old" --arg to "$new" --arg restart "$restart" '{from: $from, to: $to, restart: $restart}')"
}

# Run by the new version right after the update.
env_update_migrate() {
	CORE_VERSION=$(_env_update_version_from <"${ENV_DIR}/setup.sh")
	export CORE_VERSION
	env_migration
}

# Rebuild and restart the Web UI from a helper container: the Web UI can not replace
# its own container, it would be stopped halfway. The helper uses the Web UI image
# (docker CLI with compose and buildx) and logs to data/env-update.log.
env_update_restart_webui() {
	local container="${WEBUI_CONTAINER:-nginx-webui}" image nginx_dir log
	nginx_dir="${ENV_DIR}/.env-core/system/nginx"
	log=$(env_update_log_file)
	image=$(docker inspect -f '{{.Config.Image}}' "$container" 2>/dev/null) || return 1
	[[ -n "$image" && -f "${nginx_dir}/docker-compose.yml" ]] || return 1

	docker rm -f docker-env-webui-update >/dev/null 2>&1 || true
	docker run -d --rm --name docker-env-webui-update \
		-v /var/run/docker.sock:/var/run/docker.sock \
		-v "${ENV_DIR}:${ENV_DIR}" \
		--entrypoint bash "$image" -c '
			sleep 2
			{
				echo "[$(date -u +%FT%TZ)] Rebuilding the Web UI"
				docker compose --project-directory "$1" -f "$1/docker-compose.yml" up -d --build --force-recreate --no-deps webui
				rc=$?
				echo "[$(date -u +%FT%TZ)] Done (exit $rc)"
			} >>"$2" 2>&1' _ "$nginx_dir" "$log" >/dev/null
}

env_update_dispatch() {
	case "${1:-}" in
	status) env_update_check ;;
	apply) env_update_apply ;;
	migrate) env_update_migrate ;;
	*)
		echo '{"ok":false,"error":"unknown update command"}' >&2
		return 1
		;;
	esac
}
