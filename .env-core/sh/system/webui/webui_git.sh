#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# A site's Git repository (Web UI site page → Git):
#   git status <domain>   JSON: branch, upstream, ahead/behind, changes, last commit, remote
#   git fetch  <domain>   fetch the remote (prunes branches deleted there)
#   git pull   <domain>   fast-forward the branch to its upstream; refuses with local changes
#   git push   <domain>   push the branch (sets the upstream on the first push); never forced
#
# The repository is the site folder, or the type's content folder (wp-content, app,
# backend) when only that one has .git.
#
# The Web UI container has no SSH keys. For github.com and gitlab.com the saved token
# (TOKEN_GITHUB / TOKEN_GITLAB: Web UI Settings → Git accounts, or site menu → More → Git →
# Repo access in the terminal) is used over HTTPS,
# and an SSH remote (git@github.com:...) is read as its HTTPS address for that one
# command: the repository's own config is not changed. Other hosts get no token.

# Where the repository is: the site folder, else the content folder. Nothing when neither.
webui_git_repo_dir() {
	local root="${1:-}" type="${2:-}" rel
	[[ -n "$root" ]] || return 1
	if [[ -e "$root/.git" ]]; then
		printf '%s' "$root"
		return 0
	fi
	rel=$(webui_clone_paths "$type" 2>/dev/null | head -n 1)
	if [[ -n "$rel" && "$rel" != "." && -e "$root/$rel/.git" ]]; then
		printf '%s' "$root/$rel"
		return 0
	fi
	return 1
}

# git in the repository. safe.directory: the files may belong to another user than the
# container's, and git refuses such a repository without it.
webui_git_cmd() {
	git -c safe.directory="$WEBUI_GIT_DIR" -C "$WEBUI_GIT_DIR" "$@"
}

# Splits a remote URL into WEBUI_GIT_PROTO (ssh | https | http | file | other),
# WEBUI_GIT_HOST and WEBUI_GIT_PATH (owner/repo, without .git).
webui_git_parse_url() {
	local url="${1:-}" rest
	WEBUI_GIT_PROTO="other"
	WEBUI_GIT_HOST=""
	WEBUI_GIT_PATH=""

	case "$url" in
	ssh://*)
		rest="${url#ssh://}"
		rest="${rest#*@}"
		WEBUI_GIT_PROTO="ssh"
		WEBUI_GIT_HOST="${rest%%/*}"
		WEBUI_GIT_HOST="${WEBUI_GIT_HOST%%:*}"
		WEBUI_GIT_PATH="${rest#*/}"
		;;
	https://* | http://*)
		WEBUI_GIT_PROTO="${url%%://*}"
		rest="${url#*://}"
		# Credentials in the address (user:token@) are not shown or used for the host.
		[[ "${rest%%/*}" == *@* ]] && rest="${rest#*@}"
		WEBUI_GIT_HOST="${rest%%/*}"
		WEBUI_GIT_HOST="${WEBUI_GIT_HOST%%:*}"
		WEBUI_GIT_PATH="${rest#*/}"
		;;
	file://* | /*)
		WEBUI_GIT_PROTO="file"
		;;
	*@*:*)
		rest="${url#*@}"
		WEBUI_GIT_PROTO="ssh"
		WEBUI_GIT_HOST="${rest%%:*}"
		WEBUI_GIT_PATH="${rest#*:}"
		;;
	esac
	WEBUI_GIT_PATH="${WEBUI_GIT_PATH%/}"
	WEBUI_GIT_PATH="${WEBUI_GIT_PATH%.git}"
	WEBUI_GIT_HOST=$(printf '%s' "$WEBUI_GIT_HOST" | tr '[:upper:]' '[:lower:]')
}

# github | gitlab for the two hosts a saved token belongs to; other for the rest.
webui_git_provider() {
	case "${1:-}" in
	github.com) printf 'github' ;;
	gitlab.com) printf 'gitlab' ;;
	*) printf 'other' ;;
	esac
}

# The address to show: credentials removed.
webui_git_display_url() {
	printf '%s' "${1:-}" | sed -E 's#^(https?://)[^/@]+@#\1#'
}

webui_git_token() {
	case "${1:-}" in
	github) settings_get TOKEN_GITHUB "$FILE_SETTINGS" ;;
	gitlab) settings_get TOKEN_GITLAB "$FILE_SETTINGS" ;;
	esac
}

# The remote of the current branch: its configured one, else origin, else the first.
webui_git_remote_name() {
	local branch remote
	branch=$(webui_git_cmd symbolic-ref --short -q HEAD 2>/dev/null) || branch=""
	if [[ -n "$branch" ]]; then
		remote=$(webui_git_cmd config --get "branch.${branch}.remote" 2>/dev/null) || remote=""
		if [[ -n "$remote" && "$remote" != "." ]]; then
			printf '%s' "$remote"
			return 0
		fi
	fi
	if grep -qx origin <<<"$(webui_git_cmd remote 2>/dev/null)"; then
		printf 'origin'
		return 0
	fi
	remote=$(webui_git_cmd remote 2>/dev/null | head -n 1)
	[[ -n "$remote" ]] || return 1
	printf '%s' "$remote"
}

# Runs a git command that talks to REMOTE: with the saved token for github.com and
# gitlab.com (an SSH address read as HTTPS), without one elsewhere. An SSH remote with no
# token can not work here (no keys): says how to fix it instead of failing on ssh.
webui_git_remote_run() {
	local remote="$1" url provider token user name
	shift
	# Set when this function has already said why it failed: the caller's own, more
	# general message ("pull first") would point the wrong way.
	WEBUI_GIT_EXPLAINED=""
	url=$(webui_git_cmd remote get-url "$remote" 2>/dev/null) || url=""
	webui_git_parse_url "$url"
	provider=$(webui_git_provider "$WEBUI_GIT_HOST")
	token=$(webui_git_token "$provider")
	[[ "$provider" == "github" ]] && name="GitHub" || name="GitLab"

	if [[ -n "$token" ]]; then
		[[ "$provider" == "gitlab" ]] && user="oauth2" || user="x-access-token"
		git_with_token "$token" "$user" \
			-c safe.directory="$WEBUI_GIT_DIR" \
			-c credential.helper= \
			-c "url.https://${WEBUI_GIT_HOST}/.insteadOf=git@${WEBUI_GIT_HOST}:" \
			-c "url.https://${WEBUI_GIT_HOST}/.insteadOf=ssh://git@${WEBUI_GIT_HOST}/" \
			-C "$WEBUI_GIT_DIR" "$@"
		return
	fi

	if [[ "$WEBUI_GIT_PROTO" == "ssh" ]]; then
		WEBUI_GIT_EXPLAINED=1
		case "$provider" in
		github | gitlab)
			ECHO_ERROR "${remote} uses SSH (${url}) and the Web UI has no SSH keys."
			ECHO_INFO "Save a ${name} token in Settings → Git accounts (or the terminal: site menu → More → Git → Repo access): it is then used over HTTPS."
			;;
		*)
			ECHO_ERROR "${remote} uses SSH (${url}) and the Web UI has no SSH keys: use a terminal for ${WEBUI_GIT_HOST:-this host}."
			;;
		esac
		return 1
	fi

	# GitHub and GitLab never take a push without signing in: no need to ask them.
	if [[ "${1:-}" == "push" && "$provider" != "other" ]]; then
		WEBUI_GIT_EXPLAINED=1
		ECHO_ERROR "Pushing to ${name} needs a token, and none is saved."
		ECHO_INFO "Save one in Settings → Git accounts (or the terminal: site menu → More → Git → Repo access)."
		return 1
	fi

	if ! GIT_TERMINAL_PROMPT=0 git -c safe.directory="$WEBUI_GIT_DIR" -C "$WEBUI_GIT_DIR" "$@"; then
		# A private repository asks for a name and password, which nobody can type here.
		if [[ "$provider" != "other" ]]; then
			WEBUI_GIT_EXPLAINED=1
			ECHO_ERROR "${name} refused without a token: a private repository needs one."
			ECHO_INFO "Save one in Settings → Git accounts (or the terminal: site menu → More → Git → Repo access)."
		fi
		return 1
	fi
}

# The repository's state as JSON. No network: ahead/behind are as of the last fetch.
webui_git_status_json() {
	local dir="${WEBUI_GIT_DIR:-}"
	local branch="" upstream="" remote="" url="" provider="" counts="" ahead=0 behind=0
	local porcelain="" changed=0 untracked=0 last="" hash="" subject="" author="" date=""
	local git_dir="" fetched="" token_saved=false rel=""

	if [[ -z "$dir" ]]; then
		jq -nc '{ok: true, repo: false}'
		return 0
	fi

	branch=$(webui_git_cmd symbolic-ref --short -q HEAD 2>/dev/null) || branch=""
	upstream=$(webui_git_cmd rev-parse --abbrev-ref --symbolic-full-name '@{u}' 2>/dev/null) || upstream=""
	remote=$(webui_git_remote_name) || remote=""
	if [[ -n "$remote" ]]; then
		url=$(webui_git_cmd remote get-url "$remote" 2>/dev/null) || url=""
	fi
	webui_git_parse_url "$url"
	provider=$(webui_git_provider "$WEBUI_GIT_HOST")
	[[ -n "$(webui_git_token "$provider")" ]] && token_saved=true

	if [[ -n "$upstream" ]]; then
		counts=$(webui_git_cmd rev-list --left-right --count 'HEAD...@{u}' 2>/dev/null) || counts=""
		if [[ "$counts" =~ ^([0-9]+)[[:space:]]+([0-9]+)$ ]]; then
			ahead="${BASH_REMATCH[1]}"
			behind="${BASH_REMATCH[2]}"
		fi
	fi

	porcelain=$(webui_git_cmd status --porcelain 2>/dev/null) || porcelain=""
	if [[ -n "$porcelain" ]]; then
		untracked=$(printf '%s\n' "$porcelain" | grep -c '^??' || true)
		changed=$(printf '%s\n' "$porcelain" | grep -vc '^??' || true)
	fi

	last=$(webui_git_cmd log -1 --format='%h%x1f%s%x1f%an%x1f%cI' 2>/dev/null) || last=""
	if [[ -n "$last" ]]; then
		IFS=$'\x1f' read -r hash subject author date <<<"$last"
	fi

	git_dir=$(webui_git_cmd rev-parse --absolute-git-dir 2>/dev/null) || git_dir=""
	# A failed fetch leaves FETCH_HEAD empty: only a non-empty one counts.
	[[ -n "$git_dir" && -s "$git_dir/FETCH_HEAD" ]] && fetched=$(file_mtime "$git_dir/FETCH_HEAD" 2>/dev/null || true)

	rel="${dir#"${ENV_DIR}"/}"

	jq -nc \
		--arg path "$rel" \
		--arg branch "$branch" \
		--arg upstream "$upstream" \
		--arg remote "$remote" \
		--arg url "$(webui_git_display_url "$url")" \
		--arg protocol "$WEBUI_GIT_PROTO" \
		--arg host "$WEBUI_GIT_HOST" \
		--arg repoPath "$WEBUI_GIT_PATH" \
		--arg provider "$provider" \
		--argjson tokenSaved "$token_saved" \
		--argjson ahead "$ahead" \
		--argjson behind "$behind" \
		--argjson changed "$changed" \
		--argjson untracked "$untracked" \
		--arg hash "$hash" \
		--arg subject "$subject" \
		--arg author "$author" \
		--arg date "$date" \
		--arg fetched "$fetched" \
		'{
			ok: true, repo: true, path: $path,
			branch: $branch, detached: ($branch == ""), upstream: $upstream,
			remote: $remote, url: $url, protocol: $protocol, host: $host, repoPath: $repoPath,
			provider: $provider, tokenSaved: $tokenSaved,
			ahead: $ahead, behind: $behind, changed: $changed, untracked: $untracked,
			last: (if $hash == "" then null else {hash: $hash, subject: $subject, author: $author, date: $date} end),
			fetchedAt: (if $fetched == "" then null else ($fetched | tonumber) end)
		}'
}

webui_git_fetch() {
	local remote
	remote=$(webui_git_remote_name) || {
		ECHO_ERROR "This repository has no remote."
		return 1
	}
	ECHO_YELLOW "Fetching ${remote}..."
	webui_git_remote_run "$remote" fetch --prune "$remote" || return 1
	ECHO_SUCCESS "Fetched ${remote}"
}

webui_git_pull() {
	local branch upstream remote
	branch=$(webui_git_cmd symbolic-ref --short -q HEAD 2>/dev/null) || branch=""
	if [[ -z "$branch" ]]; then
		ECHO_ERROR "No branch is checked out (detached HEAD): switch to a branch in a terminal first."
		return 1
	fi
	upstream=$(webui_git_cmd rev-parse --abbrev-ref --symbolic-full-name '@{u}' 2>/dev/null) || upstream=""
	if [[ -z "$upstream" ]]; then
		ECHO_ERROR "${branch} has no upstream branch: push it first, or set one in a terminal."
		return 1
	fi
	if [[ -n "$(webui_git_cmd status --porcelain --untracked-files=no 2>/dev/null)" ]]; then
		ECHO_ERROR "${branch} has changes that are not committed: commit or stash them first."
		return 1
	fi
	remote=$(webui_git_cmd config --get "branch.${branch}.remote" 2>/dev/null) || remote=""
	[[ -n "$remote" ]] || remote=$(webui_git_remote_name) || remote=""

	ECHO_YELLOW "Pulling ${upstream} into ${branch}..."
	if ! webui_git_remote_run "$remote" pull --ff-only --no-rebase; then
		[[ -n "$WEBUI_GIT_EXPLAINED" ]] && return 1
		ECHO_ERROR "Could not fast-forward ${branch} to ${upstream}. If both have new commits, merge or rebase in a terminal."
		return 1
	fi
	ECHO_SUCCESS "${branch} is up to date with ${upstream}"
}

webui_git_push() {
	local branch upstream remote target
	branch=$(webui_git_cmd symbolic-ref --short -q HEAD 2>/dev/null) || branch=""
	if [[ -z "$branch" ]]; then
		ECHO_ERROR "No branch is checked out (detached HEAD): switch to a branch in a terminal first."
		return 1
	fi
	upstream=$(webui_git_cmd rev-parse --abbrev-ref --symbolic-full-name '@{u}' 2>/dev/null) || upstream=""
	remote=$(webui_git_cmd config --get "branch.${branch}.remote" 2>/dev/null) || remote=""
	[[ -n "$remote" && "$remote" != "." ]] || remote=$(webui_git_remote_name) || {
		ECHO_ERROR "This repository has no remote."
		return 1
	}

	if [[ -n "$upstream" && "$upstream" == "${remote}/"* ]]; then
		target="${upstream#"${remote}"/}"
		ECHO_YELLOW "Pushing ${branch} to ${remote}/${target}..."
		if ! webui_git_remote_run "$remote" push "$remote" "HEAD:refs/heads/${target}"; then
			[[ -n "$WEBUI_GIT_EXPLAINED" ]] && return 1
			ECHO_ERROR "Push was refused or failed. If ${upstream} has commits you do not have, pull first."
			return 1
		fi
	else
		ECHO_YELLOW "Pushing ${branch} to ${remote} (first push: sets the upstream)..."
		webui_git_remote_run "$remote" push -u "$remote" "$branch" || return 1
	fi
	ECHO_SUCCESS "Pushed ${branch}"
}

webui_git() {
	local action="${1:-}" domain="${2:-}"

	case "$action" in
	status | fetch | pull | push) ;;
	*)
		ECHO_ERROR "Unknown git action: ${action}"
		return 1
		;;
	esac

	webui_cli_boot
	webui_select_project "$domain" || return 1
	CLI_NONINTERACTIVE=1

	WEBUI_GIT_DIR=$(webui_git_repo_dir "$PROJECT_ROOT_DIR" "${PROJECT_TYPE:-}") || WEBUI_GIT_DIR=""

	if [[ "$action" == "status" ]]; then
		webui_git_status_json
		return
	fi
	if [[ -z "$WEBUI_GIT_DIR" ]]; then
		ECHO_ERROR "${domain} is not a Git repository."
		return 1
	fi

	case "$action" in
	fetch) webui_git_fetch ;;
	pull) webui_git_pull ;;
	push) webui_git_push ;;
	esac
}
