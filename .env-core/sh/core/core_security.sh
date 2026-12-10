#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

is_safe_hostname() {
	local name="${1:-}"
	[[ -n "$name" ]] || return 1
	[[ "$name" != *".."* ]] || return 1
	[[ "$name" =~ ^[A-Za-z0-9]([A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$ ]]
}

is_safe_ident() {
	local name="${1:-}"
	[[ "$name" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]]
}

is_https_or_git_url() {
	local url="${1:-}"
	[[ "$url" =~ ^(https://|git@) ]]
}

protect_settings_file() {
	if [[ -f "$FILE_SETTINGS" ]]; then
		chmod 600 "$FILE_SETTINGS" 2>/dev/null || true
	fi
}

# Load KEY=VAL files without executing shell in values (no source).
env_load_file() {
	local file="${1:-}"
	local key value ref quoted

	[[ -f "$file" ]] || return 1

	while IFS= read -r line || [[ -n "$line" ]]; do
		[[ "$line" =~ ^[[:space:]]*# ]] && continue
		[[ "$line" =~ ^[[:space:]]*$ ]] && continue
		[[ "$line" == *"="* ]] || continue

		key="${line%%=*}"
		value="${line#*=}"
		key="${key%"${key##*[![:space:]]}"}"
		key="${key#"${key%%[![:space:]]*}"}"

		is_safe_ident "$key" || continue
		case "$key" in
		PATH | LD_PRELOAD | LD_LIBRARY_PATH | BASH_ENV | ENV | SHELLOPTS | IFS)
			continue
			;;
		esac

		value="${value#"${value%%[![:space:]]*}"}"
		quoted=""
		case "$value" in
		\'*\')
			value="${value#\'}"
			value="${value%\'}"
			quoted="single"
			;;
		\"*\")
			value="${value#\"}"
			value="${value%\"}"
			;;
		esac

		# A whole value of ${NAME} takes NAME's value, as Docker Compose reads it
		# (e.g. DB_NAME="${MYSQL_DATABASE}"). Single quotes stay literal, as in Compose.
		# Only this exact form is expanded, by name lookup, so nothing is executed.
		if [[ "$quoted" != "single" && "$value" =~ ^\$\{([A-Za-z_][A-Za-z0-9_]*)\}$ ]]; then
			ref="${BASH_REMATCH[1]}"
			value="${!ref-}"
		fi

		printf -v "$key" '%s' "$value"
		export "${key?}"
	done <"$file"
}

# git_with_token TOKEN USER GIT_ARGS...: runs git with TOKEN as the HTTPS password and
# USER as the name (x-access-token when empty; GitHub takes any, GitLab wants oauth2).
# The token goes through a temporary askpass script and the environment, never into a
# remote URL, .git/config or the command line. No prompt: a wrong token fails at once.
git_with_token() {
	local token="$1" user="${2:-x-access-token}"
	local askpass
	local status=0
	shift 2

	askpass=$(mktemp "${TMPDIR:-/tmp}/git-askpass.XXXXXX") || return 1
	chmod 700 "$askpass"
	cat >"$askpass" <<'EOF'
#!/bin/sh
case "$1" in
*Username*|*username*) echo "$GIT_ASKPASS_USER" ;;
*) echo "$GIT_ASKPASS_TOKEN" ;;
esac
EOF

	GIT_ASKPASS_USER="$user" GIT_ASKPASS_TOKEN="$token" GIT_ASKPASS="$askpass" GIT_TERMINAL_PROMPT=0 \
		git "$@" || status=$?
	rm -f "$askpass"
	return "$status"
}

git_push_origin_with_token() {
	git_with_token "$1" "x-access-token" push -u origin master
}
