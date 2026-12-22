#!/bin/bash

unit_source "core/migration/core_migration.sh"
unit_source "core/core_loader.sh"
unit_source "system/webui/webui_git.sh"
unit_source "project/tools/git/git_author.sh"

ga_saved_home="$HOME" ga_saved_loaded="${ENV_SYSTEM_LOADED-}"
export HOME="$UNIT_TMP/git-author" ENV_SYSTEM_LOADED=1
export GIT_CONFIG_GLOBAL="$HOME/.gitconfig"
mkdir -p "$HOME"

assert_eq "github.com/Owner" "$(git_author_account "git@github.com:Owner/repo.git")" "account of an SSH address"
assert_eq "gitlab.com/group" "$(git_author_account "https://gitlab.com/group/sub/repo.git")" "account of an HTTPS address"
assert_eq "github.com/Owner" "$(git_author_account "github.com/Owner/")" "account as host/owner"
assert_eq "github.com/Owner" "$(git_author_account " Owner ")" "a bare owner is on GitHub"
assert_false "an empty account is refused" git_author_account ""
assert_false "a local path is refused" git_author_account "/srv/repo"
assert_false "wildcards are refused" git_author_account "github.com/*"

assert_true "an email" git_author_email_ok "me@example.com"
assert_false "not an email" git_author_email_ok "me"
assert_false "an email with brackets" git_author_email_ok "<me@example.com>"

git config --global user.name "Work Name"
git config --global user.email "work@example.com"
for ga_repo in ssh https other none; do git init -q "$HOME/$ga_repo" 2>/dev/null; done
git -C "$HOME/ssh" remote add origin "git@github.com:Owner/a.git"
git -C "$HOME/https" remote add origin "https://github.com/Owner/b.git"
git -C "$HOME/other" remote add origin "git@github.com:OwnerTwo/c.git"

# Folders as people type them.
git init -q "$HOME/my site" 2>/dev/null
ga_top=$(git -C "$HOME/ssh" rev-parse --show-toplevel)
ga_env="$ENV_DIR"
ENV_DIR="$HOME/other"
# shellcheck disable=SC2088 # typed as text, the helper expands it
assert_eq "$ga_top" "$(git_author_find_repo "~/ssh ")" "a folder with ~ and a space after it"
assert_eq "$ga_top" "$(git_author_find_repo "'$HOME/ssh'")" "a folder in quotes"
assert_eq "$ga_top" "$(git_author_find_repo "ssh")" "a plain name next to docker-env"
assert_eq "${ga_top%ssh}my site" "$(git_author_find_repo "$HOME/my\\ site")" "a dragged folder with a space"
assert_false "a missing folder" git_author_find_repo "$HOME/nothing"
assert_false "an address is not a folder" git_author_find_repo "git@github.com:Owner/a.git"
ENV_DIR="$ga_env"

if git_author_rules_supported; then
	git_author_rule_set "github.com/Owner" "My Name" "old@example.com"
	git_author_rule_set "github.com/Owner" "My Name" "me@example.com"
	assert_eq "My Name <me@example.com>" "$(git_author_of "$HOME/ssh")" "the rule reaches an SSH remote"
	assert_eq "My Name <me@example.com>" "$(git_author_of "$HOME/https")" "and an HTTPS remote"
	assert_eq "Work Name <work@example.com>" "$(git_author_of "$HOME/other")" "an account with a longer name keeps the default"
	assert_eq "Work Name <work@example.com>" "$(git_author_of "$HOME/none")" "so does a repository without a remote"
	assert_eq "github.com/Owner" "$(git_author_rules)" "setting it twice leaves one rule"
	assert_eq "github.com/Owner" "$(git_author_repo_account "$HOME/ssh")" "a repository's account"
	assert_false "no own author in the repository" git_author_repo_has_own "$HOME/ssh"
	git -C "$HOME/ssh" config user.email "own@example.com"
	assert_true "an own author is noticed" git_author_repo_has_own "$HOME/ssh"
	assert_eq "My Name <own@example.com>" "$(git_author_of "$HOME/ssh")" "the repository's own email wins"
	git_author_rule_remove "github.com/Owner"
	assert_eq "" "$(git_author_rules)" "the rule is removed"
	assert_false "with its file" test -e "$(git_author_rule_file "github.com/Owner")"
	assert_eq "Work Name <work@example.com>" "$(git_author_of "$HOME/https")" "the default is back"
	assert_eq "work@example.com" "$(git config --global user.email)" "the global author is untouched"
else
	echo "  (Git older than ${GIT_AUTHOR_MIN_VERSION}: account rules not tested)"
fi

export HOME="$ga_saved_home"
unset GIT_CONFIG_GLOBAL ga_repo ga_top ga_env
if [[ -n "$ga_saved_loaded" ]]; then export ENV_SYSTEM_LOADED="$ga_saved_loaded"; else unset ENV_SYSTEM_LOADED; fi
