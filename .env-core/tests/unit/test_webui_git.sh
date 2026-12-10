#!/bin/bash

# SC2329: stubs are called by the code under test.
# shellcheck disable=SC2329

unit_source "core/core_helpers.sh"
unit_source "core/core_system_check.sh"
unit_source "core/core_security.sh"
unit_source "system/webui/webui_clone.sh"
unit_source "system/webui/webui_git.sh"

wg_tmp="$UNIT_TMP/git"
mkdir -p "$wg_tmp"
wg_saved_settings="$FILE_SETTINGS"
FILE_SETTINGS="$wg_tmp/settings.log"
: >"$FILE_SETTINGS"

# Git and the CLI's messages are not part of the test output.
wg_quiet() {
	"$@" >/dev/null 2>&1
}

wg_git() {
	git -c user.name=Test -c user.email=test@example.com -c init.defaultBranch=main -c commit.gpgsign=false "$@"
}

# --- remote addresses ---
webui_git_parse_url "git@github.com:Owner/Repo.git"
assert_eq "ssh github.com Owner/Repo" "$WEBUI_GIT_PROTO $WEBUI_GIT_HOST $WEBUI_GIT_PATH" "scp-style SSH address"
webui_git_parse_url "ssh://git@GitLab.com:22/group/sub/repo.git"
assert_eq "ssh gitlab.com group/sub/repo" "$WEBUI_GIT_PROTO $WEBUI_GIT_HOST $WEBUI_GIT_PATH" "ssh:// address with a port, host in lower case"
webui_git_parse_url "https://user:secret@github.com/owner/repo"
assert_eq "https github.com owner/repo" "$WEBUI_GIT_PROTO $WEBUI_GIT_HOST $WEBUI_GIT_PATH" "credentials are not part of the host"
webui_git_parse_url "/srv/git/repo.git"
assert_eq "file" "$WEBUI_GIT_PROTO" "a local path"
assert_eq "https://github.com/owner/repo.git" "$(webui_git_display_url "https://user:secret@github.com/owner/repo.git")" "credentials are not shown"

assert_eq "github" "$(webui_git_provider github.com)" "github.com"
assert_eq "gitlab" "$(webui_git_provider gitlab.com)" "gitlab.com"
assert_eq "other" "$(webui_git_provider gitlab.example.com)" "a self-hosted GitLab gets no saved token"

# --- where the repository is ---
mkdir -p "$wg_tmp/wp/wp-content" "$wg_tmp/plain"
assert_false "no .git, no repository" webui_git_repo_dir "$wg_tmp/plain" nextjs
wg_git init -q "$wg_tmp/wp/wp-content"
assert_eq "$wg_tmp/wp/wp-content" "$(webui_git_repo_dir "$wg_tmp/wp" wordpress)" "WordPress: wp-content when only it has .git"
wg_git init -q "$wg_tmp/wp"
assert_eq "$wg_tmp/wp" "$(webui_git_repo_dir "$wg_tmp/wp" wordpress)" "the site folder comes first"

# --- status, fetch, pull and push against a local remote ---
wg_git init -q --bare "$wg_tmp/remote.git"
wg_git clone -q "$wg_tmp/remote.git" "$wg_tmp/site" 2>/dev/null
WEBUI_GIT_DIR="$wg_tmp/site"
printf 'one\n' >"$WEBUI_GIT_DIR/a.txt"
wg_git -C "$WEBUI_GIT_DIR" add a.txt
wg_git -C "$WEBUI_GIT_DIR" commit -qm "First commit"

wg_json=$(webui_git_status_json)
assert_eq "true main  0" "$(jq -r '"\(.repo) \(.branch) \(.upstream) \(.ahead)"' <<<"$wg_json")" "a new branch has no upstream yet"
assert_eq "First commit" "$(jq -r '.last.subject' <<<"$wg_json")" "the last commit"
assert_eq "origin file other false" "$(jq -r '"\(.remote) \(.protocol) \(.provider) \(.tokenSaved)"' <<<"$wg_json")" "the remote"

assert_true "the first push sets the upstream" wg_quiet webui_git_push
wg_json=$(webui_git_status_json)
assert_eq "origin/main 0 0" "$(jq -r '"\(.upstream) \(.ahead) \(.behind)"' <<<"$wg_json")" "in step after the push"

printf 'two\n' >>"$WEBUI_GIT_DIR/a.txt"
printf 'new\n' >"$WEBUI_GIT_DIR/b.txt"
wg_json=$(webui_git_status_json)
assert_eq "1 1" "$(jq -r '"\(.changed) \(.untracked)"' <<<"$wg_json")" "changed and untracked files are counted apart"
wg_git -C "$WEBUI_GIT_DIR" commit -qam "Second commit"
assert_eq "1" "$(webui_git_status_json | jq -r '.ahead')" "one commit to push"
assert_true "push to the upstream" wg_quiet webui_git_push
assert_eq "$(wg_git -C "$WEBUI_GIT_DIR" rev-parse HEAD)" "$(git -C "$wg_tmp/remote.git" rev-parse main)" "the remote has the commit"

# Someone else pushes; fetch sees it, pull brings it.
wg_git clone -q "$wg_tmp/remote.git" "$wg_tmp/other" 2>/dev/null
printf 'theirs\n' >"$wg_tmp/other/c.txt"
wg_git -C "$wg_tmp/other" add c.txt
wg_git -C "$wg_tmp/other" commit -qm "Their commit"
wg_git -C "$wg_tmp/other" push -q origin main 2>/dev/null

assert_true "fetch" wg_quiet webui_git_fetch
wg_json=$(webui_git_status_json)
assert_eq "1" "$(jq -r '.behind' <<<"$wg_json")" "one commit to pull after the fetch"
assert_true "fetch time is recorded" test "$(jq -r '.fetchedAt' <<<"$wg_json")" -gt 0

printf 'local edit\n' >>"$WEBUI_GIT_DIR/a.txt"
assert_false "pull refuses with uncommitted changes" wg_quiet webui_git_pull
assert_eq "1" "$(webui_git_status_json | jq -r '.behind')" "nothing pulled"
wg_git -C "$WEBUI_GIT_DIR" checkout -q -- a.txt
assert_true "pull (untracked files do not block it)" wg_quiet webui_git_pull
assert_true "their file arrived" test -f "$WEBUI_GIT_DIR/c.txt"

# Diverged: pull only fast-forwards, push is never forced.
printf 'mine\n' >"$WEBUI_GIT_DIR/d.txt"
wg_git -C "$WEBUI_GIT_DIR" add d.txt
wg_git -C "$WEBUI_GIT_DIR" commit -qm "Mine"
printf 'again\n' >>"$wg_tmp/other/c.txt"
wg_git -C "$wg_tmp/other" pull -q 2>/dev/null
wg_git -C "$wg_tmp/other" commit -qam "Theirs again"
wg_git -C "$wg_tmp/other" push -q origin main 2>/dev/null
wg_remote_head=$(git -C "$wg_tmp/remote.git" rev-parse main)
assert_false "push is refused when the remote moved on" wg_quiet webui_git_push
assert_eq "$wg_remote_head" "$(git -C "$wg_tmp/remote.git" rev-parse main)" "the remote is unchanged"
assert_false "pull does not merge diverged branches" wg_quiet webui_git_pull

wg_git -C "$WEBUI_GIT_DIR" checkout -q --detach
assert_false "no push from a detached HEAD" wg_quiet webui_git_push
assert_eq "true" "$(webui_git_status_json | jq -r '.detached')" "detached is reported"
wg_git -C "$WEBUI_GIT_DIR" checkout -q main

# A failed fetch empties FETCH_HEAD: it is not reported as a fetch.
wg_git -C "$WEBUI_GIT_DIR" remote set-url origin "$wg_tmp/missing.git"
assert_false "fetch from a missing remote fails" wg_quiet webui_git_fetch
assert_eq "null" "$(webui_git_status_json | jq -r '.fetchedAt')" "a failed fetch has no fetch time"

# A private GitHub repository over HTTPS with no token: says to save one.
git() {
	if [[ " $* " == *" fetch "* ]]; then
		echo "fatal: could not read Username for 'https://github.com': terminal prompts disabled" >&2
		return 128
	fi
	command git "$@"
}
wg_git -C "$WEBUI_GIT_DIR" remote set-url origin https://github.com/owner/private.git
assert_contains "$(webui_git_remote_run origin fetch origin 2>&1)" "a private repository needs one" "private repository, no token: says what to do"
unset -f git

wg_out=$(webui_git_push 2>&1)
assert_contains "$wg_out" "Pushing to GitHub needs a token" "push to GitHub without a token: refused before asking GitHub"
assert_false "no misleading pull-first hint" grep -q "pull first" <<<"$wg_out"

# --- tokens: github.com and gitlab.com only; SSH read as HTTPS for the one command ---
wg_git -C "$WEBUI_GIT_DIR" remote set-url origin git@github.com:owner/repo.git
assert_false "SSH and no token: refused before ssh runs" wg_quiet webui_git_remote_run origin fetch origin
assert_contains "$(webui_git_remote_run origin fetch origin 2>&1)" "Repo access" "says where to save a token"

git_with_token() {
	printf 'token=%s user=%s args=%s\n' "$1" "$2" "${*:3}"
}
printf 'TOKEN_GITHUB=ghp_test\nTOKEN_GITLAB=glpat_test\n' >"$FILE_SETTINGS"
wg_out=$(webui_git_remote_run origin fetch origin)
assert_contains "$wg_out" "token=ghp_test user=x-access-token" "GitHub token"
assert_contains "$wg_out" "url.https://github.com/.insteadOf=git@github.com:" "the SSH address is read as HTTPS"
assert_contains "$wg_out" "credential.helper=" "no other credential helper"
assert_eq "true" "$(webui_git_status_json | jq -r '.tokenSaved')" "the token is reported as saved"
assert_eq "git@github.com:owner/repo.git" "$(git -C "$WEBUI_GIT_DIR" remote get-url origin)" "the remote is not changed"

wg_git -C "$WEBUI_GIT_DIR" remote set-url origin https://gitlab.com/group/repo.git
assert_contains "$(webui_git_remote_run origin fetch origin)" "token=glpat_test user=oauth2" "GitLab token and name"

assert_eq "" "$(webui_git_token other)" "another host: no token"

unset -f git_with_token
unit_source "core/core_security.sh"
unset WEBUI_GIT_DIR
FILE_SETTINGS="$wg_saved_settings"
