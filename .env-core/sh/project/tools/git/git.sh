#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

git_save_access() {
	#Github
	if ask_yes_no "Save/update Github access?"; then
		git_save_token_github || true
		git_save_user_github || true
	fi

	#Gitlab
	if ask_yes_no "Save/update Gitlab access?"; then
		git_save_token_gitlab || true
		git_save_user_gitlab || true
	fi
}

git_config_fileMode() {
	local PROJECT_DIR="${PWD}/$PROJECT_TYPE/$DOMAIN_FULL/"

	if [ "$(git rev-parse --is-inside-work-tree 2>/dev/null)" == "true" ]; then
		git config core.fileMode false

		# Missing key exits 1. Under errexit that aborts create with no message.
		safe_directories=$(git config --global --get-all safe.directory || true)
		patterns=("$PROJECT_DIR")

		for pattern in "${patterns[@]}"; do
			if echo "$safe_directories" | grep -F -x -- "$pattern"; then
				ECHO_TEXT "Pattern [$pattern] is already in the global Git configuration."
			else
				git config --global --add safe.directory "$pattern"
				ECHO_TEXT "Pattern [$pattern] has been added to the global Git configuration."
			fi
		done

		if [ -d "$PROJECT_DIR" ]; then
			cd "$PROJECT_DIR" || return

			if [ -d ".git" ]; then
				git config core.fileMode false
			fi
			cd ../../ || return
		else
			ECHO_INFO "No Git repository found in [$PROJECT_DIR]"
		fi
	fi
}

git_switch_branch() {
	local PROJECT_DIR="${PWD}/$PROJECT_TYPE/$DOMAIN_FULL/"

	if ! ask_yes_no "Switch from master branch?"; then
		ECHO_YELLOW "Aborted branch switch."
		return 0
	fi

	if [ -d "$PROJECT_DIR/.git" ]; then

		default_branch='develop'
		read -rp "$(ECHO_ENTER "Enter branch [default '$default_branch']: ")" user_input
		BRANCH="${user_input:-$default_branch}"

		if git show-ref --quiet --verify "refs/heads/$BRANCH"; then
			ECHO_YELLOW "Switching to branch '$BRANCH'"

			(
				cd "$PROJECT_DIR" || exit
				git stash && git switch "$BRANCH"
			)
			cd ../../ || exit
		else
			EMPTY_LINE
			ECHO_YELLOW "Branch '$BRANCH' does not exist."
		fi

	else
		ECHO_YELLOW "Branch '$BRANCH' does not exist."
		ECHO_INFO "No Git repository found in [$PROJECT_DIR]"
	fi
}
