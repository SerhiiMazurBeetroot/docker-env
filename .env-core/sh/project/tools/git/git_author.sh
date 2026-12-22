#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# Which name and email Git writes on commits (Helpers → Git Tools → Commit author).
#
# A rule per account: the global Git config includes a small file with the name and email
# for every repository whose remote is under that account, SSH or HTTPS:
#   [includeIf "hasconfig:remote.*.url:git@github.com:Owner/**"]
#       path = ~/.gitconfig-github.com-Owner
# Git itself applies it, so it also works for new clones and outside docker-env.
# A name or email saved in the repository's own config still wins over a rule.

# hasconfig: conditions came with Git 2.36.
GIT_AUTHOR_MIN_VERSION="2.36"

git_author_rules_supported() {
	local version
	version=$(git --version 2>/dev/null | sed -n 's/^git version \([0-9.]*[0-9]\).*/\1/p')
	[[ -n "$version" ]] && ! version_lt "$version" "$GIT_AUTHOR_MIN_VERSION"
}

git_author_email_ok() {
	[[ "${1:-}" =~ ^[^[:space:]@\<\>]+@[^[:space:]@\<\>]+$ ]]
}

# git_author_account <remote address | host/owner | owner>
# Prints "host/owner"; a bare owner is on github.com. Fails for anything else.
git_author_account() {
	local input="${1:-}" account
	local valid='^[A-Za-z0-9][A-Za-z0-9.-]*/[A-Za-z0-9_][A-Za-z0-9_.-]*$'

	input="${input//[[:space:]]/}"
	input="${input#@}"
	case "$input" in
	*://* | *@*:*)
		load_system_modules
		webui_git_parse_url "$input"
		account="${WEBUI_GIT_HOST}/${WEBUI_GIT_PATH%%/*}"
		;;
	*/*)
		account="${input#*/}"
		account="${input%%/*}/${account%%/*}"
		;;
	*) account="github.com/${input}" ;;
	esac
	[[ "$account" =~ $valid ]] || return 1
	printf '%s' "$account"
}

# git_author_find_repo <folder>: prints the repository's top folder. Takes what people type
# or drag into the terminal: ~, quotes, "\ " for a space, and a plain folder name, looked up
# in the current folder and next to docker-env.
git_author_find_repo() {
	local input="${1:-}" dir

	input="${input#"${input%%[![:space:]]*}"}"
	input="${input%"${input##*[![:space:]]}"}"
	case "$input" in
	\'*\' | \"*\")
		input="${input#?}"
		input="${input%?}"
		;;
	*) input="${input//\\ / }" ;;
	esac
	[[ -n "$input" ]] || return 1
	input="${input/#\~/$HOME}"

	for dir in "$input" "$ENV_DIR/../$input"; do
		[[ -d "$dir" ]] || continue
		git -C "$dir" rev-parse --show-toplevel 2>/dev/null && return 0
	done
	return 1
}

# The account of a folder's repository, from its origin remote. Nothing without one.
git_author_repo_account() {
	local url
	url=$(git -C "$1" config --get remote.origin.url 2>/dev/null) || return 0
	git_author_account "$url" || true
}

git_author_rule_file() {
	printf '%s/.gitconfig-%s' "$HOME" "${1/\//-}"
}

# The config keys of an account's rule, one per way to write the address.
git_author_rule_keys() {
	local host="${1%%/*}" owner="${1#*/}" address
	for address in "git@${host}:${owner}/**" "ssh://git@${host}/${owner}/**" "https://${host}/${owner}/**"; do
		printf 'includeIf.hasconfig:remote.*.url:%s.path\n' "$address"
	done
}

# git_author_rule_set <host/owner> <name> <email>: makes the rule, or updates it.
git_author_rule_set() {
	local account="$1" name="$2" email="$3" file key
	file=$(git_author_rule_file "$account")

	git config --file "$file" user.name "$name" || return 1
	git config --file "$file" user.email "$email" || return 1
	while IFS= read -r key; do
		# Git expands the ~ itself, so the config also works in another home folder.
		# shellcheck disable=SC2088
		git config --global "$key" "~/$(basename "$file")" || return 1
	done < <(git_author_rule_keys "$account")
}

# Accounts that have a rule, one "host/owner" per line.
git_author_rules() {
	git config --global --get-regexp '^includeif\.hasconfig:remote\.\*\.url:https://.*\.path$' 2>/dev/null |
		sed -n 's#^[^ ]*url:https://\([^/ ]*/[^/ ]*\)/\*\*\.path ~/\.gitconfig-.*#\1#p' || true
}

git_author_rule_remove() {
	local account="$1" file key
	file=$(git_author_rule_file "$account")

	while IFS= read -r key; do
		git config --global --remove-section "${key%.path}" 2>/dev/null || true
	done < <(git_author_rule_keys "$account")
	rm -f "$file"
}

# "Name <email>" that a commit in the folder would get.
git_author_of() {
	printf '%s <%s>' "$(git -C "$1" config user.name 2>/dev/null || true)" "$(git -C "$1" config user.email 2>/dev/null || true)"
}

# The repository's own config sets a name or email, so rules do not reach it.
git_author_repo_has_own() {
	git -C "$1" config --local --get user.email >/dev/null 2>&1 || git -C "$1" config --local --get user.name >/dev/null 2>&1
}
