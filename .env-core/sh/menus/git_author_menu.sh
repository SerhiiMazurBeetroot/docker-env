#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# Helpers → Git Tools → Commit author: the name and email on commits, for every repository
# of a GitHub / GitLab account or for one repository. Terminal only: it changes the Git
# config in your home folder, which the Web UI container does not see.
# It works on the repository of the folder docker-env was started in, and shows which one.
git_author_menu() {
	local choice account
	load_project_modules

	while true; do
		EMPTY_LINE
		menu_header "Commit author"
		ECHO_KEY_VALUE "Default:" "$(git config --global user.name || true) <$(git config --global user.email || true)>"
		while IFS= read -r account; do
			[[ -n "$account" ]] || continue
			ECHO_KEY_VALUE "${account}:" "$(git config --file "$(git_author_rule_file "$account")" user.name || true) <$(git config --file "$(git_author_rule_file "$account")" user.email || true)>"
		done < <(git_author_rules)
		git_author_menu_here
		ECHO_YELLOW "[0] Return to the previous menu"
		menu_row 1 "Set for an account" "all its repositories, new ones too"
		if [[ -n "$GIT_AUTHOR_DIR" ]]; then
			menu_row 2 "Set for this repository" "$(basename "$GIT_AUTHOR_DIR") only"
		else
			menu_row 2 "Set for one repository" "asks for its folder"
		fi
		menu_row 3 "Remove an account's rule" "" "$RED"

		choice=$(GET_USER_INPUT "select_one_of")
		case "${choice//[[:space:]]/}" in
		0) return 0 ;;
		1) git_author_menu_account || true ;;
		2) git_author_menu_repo || true ;;
		3) git_author_menu_remove || true ;;
		*) ECHO_WARN_RED "Invalid selection. Please try again." ;;
		esac
	done
}

# Asks for the name and email; sets GIT_AUTHOR_NEW_NAME and GIT_AUTHOR_NEW_EMAIL.
git_author_ask() {
	local name="$1" email="$2"
	GIT_AUTHOR_NEW_NAME=$(GET_USER_INPUT "enter" "Name [default '${name}']: ")
	GIT_AUTHOR_NEW_NAME="${GIT_AUTHOR_NEW_NAME:-$name}"
	GIT_AUTHOR_NEW_EMAIL=$(GET_USER_INPUT "enter" "Email [default '${email}']: ")
	GIT_AUTHOR_NEW_EMAIL="${GIT_AUTHOR_NEW_EMAIL:-$email}"

	if [[ -z "$GIT_AUTHOR_NEW_NAME" ]]; then
		ECHO_ERROR "The name is empty"
		return 1
	fi
	if ! git_author_email_ok "$GIT_AUTHOR_NEW_EMAIL"; then
		ECHO_ERROR "This is not an email address: ${GIT_AUTHOR_NEW_EMAIL}"
		return 1
	fi
}

# Sets GIT_AUTHOR_DIR to the current folder's repository ("" outside one) and shows it,
# with the author its commits get and where that is set.
git_author_menu_here() {
	local account source
	GIT_AUTHOR_DIR=$(git rev-parse --show-toplevel 2>/dev/null || true)
	EMPTY_LINE
	if [[ -z "$GIT_AUTHOR_DIR" ]]; then
		ECHO_KEY_VALUE "You are in:" "$(pwd) (not a git repository)"
		return 0
	fi

	account=$(git_author_repo_account "$GIT_AUTHOR_DIR")
	if git_author_repo_has_own "$GIT_AUTHOR_DIR"; then
		source="set in this repository"
	elif [[ -n "$account" ]] && grep -qxF -- "$account" <<<"$(git_author_rules)"; then
		source="from the rule for ${account}"
	else
		source="the default"
	fi
	ECHO_KEY_VALUE "This repository:" "$GIT_AUTHOR_DIR"
	ECHO_KEY_VALUE "Remote account:" "${account:-no remote yet}"
	ECHO_KEY_VALUE "Commits get:" "$(git_author_of "$GIT_AUTHOR_DIR") · ${source}"
}

# Only outside a repository: asks for its folder and sets GIT_AUTHOR_DIR.
git_author_ask_repo() {
	local input
	input=$(GET_USER_INPUT "enter" "Repository folder, e.g. ~/projects/my-site: ")
	if ! GIT_AUTHOR_DIR=$(git_author_find_repo "$input"); then
		ECHO_ERROR "No git repository in: ${input:-(empty)}. Enter a folder, or start docker-env inside the repository."
		return 1
	fi
	ECHO_KEY_VALUE "Now:" "$(git_author_of "$GIT_AUTHOR_DIR")"
}

git_author_menu_account() {
	local suggested input account file

	if ! git_author_rules_supported; then
		ECHO_ERROR "This needs Git ${GIT_AUTHOR_MIN_VERSION} or newer. Update Git, or set the author for one repository."
		return 1
	fi

	suggested=$(git_author_repo_account "$(pwd)")
	input=$(GET_USER_INPUT "enter" "Account or repository address, e.g. github.com/owner${suggested:+ [default '${suggested}']}: ")
	if ! account=$(git_author_account "${input:-$suggested}"); then
		ECHO_ERROR "Enter an account like github.com/owner, or a repository address"
		return 1
	fi

	file=$(git_author_rule_file "$account")
	git_author_ask \
		"$(git config --file "$file" user.name 2>/dev/null || git config user.name || true)" \
		"$(git config --file "$file" user.email 2>/dev/null || git config user.email || true)" || return 1

	if ! git_author_rule_set "$account" "$GIT_AUTHOR_NEW_NAME" "$GIT_AUTHOR_NEW_EMAIL"; then
		ECHO_ERROR "Could not write the Git config in ${HOME}"
		return 1
	fi
	ECHO_SUCCESS "Commits in ${account} repositories: ${GIT_AUTHOR_NEW_NAME} <${GIT_AUTHOR_NEW_EMAIL}>"
	ECHO_TEXT "It works once a repository has its remote: in a new one, add the remote before the first commit."
	ECHO_TEXT "Commits you already made keep their author."
}

git_author_menu_repo() {
	if [[ -z "$GIT_AUTHOR_DIR" ]]; then
		git_author_ask_repo || return 1
	fi
	ECHO_TEXT "For ${GIT_AUTHOR_DIR}. Press Enter to keep a value."
	git_author_ask "$(git -C "$GIT_AUTHOR_DIR" config user.name || true)" "$(git -C "$GIT_AUTHOR_DIR" config user.email || true)" || return 1
	git -C "$GIT_AUTHOR_DIR" config --local user.name "$GIT_AUTHOR_NEW_NAME" || return 1
	git -C "$GIT_AUTHOR_DIR" config --local user.email "$GIT_AUTHOR_NEW_EMAIL" || return 1
	ECHO_SUCCESS "Commits in ${GIT_AUTHOR_DIR}: $(git_author_of "$GIT_AUTHOR_DIR")"
}

git_author_menu_remove() {
	local choice account index
	local -a accounts=()

	while IFS= read -r account; do
		[[ -n "$account" ]] && accounts+=("$account")
	done < <(git_author_rules)
	if ((${#accounts[@]} == 0)); then
		ECHO_TEXT "No account rules"
		return 0
	fi

	ECHO_YELLOW "[0] Cancel"
	for ((index = 0; index < ${#accounts[@]}; index++)); do
		menu_row "$((index + 1))" "${accounts[$index]}"
	done
	choice=$(GET_USER_INPUT "select_one_of")
	account=$(menu_pick_key "$choice" "${accounts[@]}")
	[[ -n "$account" ]] || return 0
	git_author_rule_remove "$account"
	ECHO_SUCCESS "Removed. ${account} repositories use your default author again."
}
