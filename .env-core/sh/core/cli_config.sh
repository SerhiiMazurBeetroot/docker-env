#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# .docker-env.yml in a site's own repository: what docker-env needs to make the same site
# on another computer.
#   docker-env config [--force]                  writes it for the site you are in
#   docker-env create --from <address | folder>  makes a site from a repository that has it
#
# The database and the docker folder are not in it: the new site is made by the normal create
# step (ports, certificate, hosts entry), as for Import (webui_export.sh), then the
# repository's files go into it.
#
# The file is a small part of YAML, read here without a YAML tool (none is on macOS or in the
# Web UI image): "key: value", one level under "versions", a list under "services" and under
# each name in "hooks" (run by project/tools/hooks/hooks.sh), a value or a list under each name
# in "commands" (project/tools/commands/commands.sh), comments.

CLI_CONFIG_FILE=".docker-env.yml"

# Name in the file → version key of the create step, and its family in the version catalog.
_cli_config_version_key() {
	case "$1" in
	php) printf 'PHP_VERSION' ;;
	wordpress) printf 'WP_VERSION' ;;
	node) printf 'NODE_VERSION' ;;
	nextjs) printf 'NEXTJS_VERSION' ;;
	directus) printf 'DIRECTUS_VERSION' ;;
	*) return 1 ;;
	esac
}

# --- Reading -----------------------------------------------------------------------------

_cli_config_trim() {
	local value="${1#"${1%%[![:space:]]*}"}"
	printf '%s' "${value%"${value##*[![:space:]]}"}"
}

# A value without its quotes and the comment after it. 1 when a quote is not closed or text
# follows it.
_cli_config_value() {
	local value quote rest
	value=$(_cli_config_trim "$1")
	case "$value" in
	\"* | \'*)
		quote="${value:0:1}"
		value="${value:1}"
		[[ "$value" == *"$quote"* ]] || return 1
		rest=$(_cli_config_trim "${value#*"$quote"}")
		[[ -z "$rest" || "$rest" == "#"* ]] || return 1
		value="${value%%"$quote"*}"
		;;
	"#"*) value="" ;;
	*) value=$(_cli_config_trim "${value%%[[:space:]]#*}") ;;
	esac
	printf '%s' "$value"
}

# cli_config_parse FILE: the file as JSON. What it does not know is left out with a warning,
# so a file from a newer docker-env still works.
cli_config_parse() {
	local file="$1" line key value item section="" hook="" command="" indent="" number=0 rows="" bad=0
	local top='^([A-Za-z_][A-Za-z0-9_-]*):([[:space:]].*)?$'
	local nested='^ +([A-Za-z_][A-Za-z0-9_-]*):([[:space:]].*)?$'
	local listed='^ *-([[:space:]].*)$'

	while IFS= read -r line || [[ -n "$line" ]]; do
		number=$((number + 1))
		line="${line%$'\r'}"
		[[ "$line" =~ ^[[:space:]]*(#.*)?$ || "$line" == "---" ]] && continue

		if [[ "$line" =~ $top ]]; then
			key="${BASH_REMATCH[1]}"
			section="$key"
			value=$(_cli_config_value "${BASH_REMATCH[2]:-}") || { bad=1 && break; }
			case "$key" in
			type | name | domain | folder | table_prefix | multisite)
				rows+="${key}"$'\t'"${value}"$'\n'
				;;
			versions)
				[[ -z "$value" || "$value" == "{}" ]] || { bad=1 && break; }
				;;
			hooks)
				[[ -z "$value" || "$value" == "{}" ]] || { bad=1 && break; }
				hook=""
				;;
			commands)
				[[ -z "$value" || "$value" == "{}" ]] || { bad=1 && break; }
				command=""
				indent=""
				;;
			services)
				rows+="services"$'\n'
				if [[ -n "$value" ]]; then
					[[ "$value" == "["*"]" ]] || { bad=1 && break; }
					value="${value#\[}"
					value="${value%\]},"
					while [[ -n "$value" ]]; do
						item=$(_cli_config_value "${value%%,*}") || { bad=1 && break 2; }
						value="${value#*,}"
						[[ -z "$item" ]] || rows+="service"$'\t'"${item}"$'\n'
					done
				fi
				;;
			*)
				section="?"
				_cli_site_error "${CLI_CONFIG_FILE}: \"${key}\" is not known to this docker-env, so it is not used."
				;;
			esac
		elif [[ "$section" == "?" ]]; then
			continue
		elif [[ "$section" == "versions" && "$line" =~ $nested ]]; then
			key="${BASH_REMATCH[1]}"
			value=$(_cli_config_value "${BASH_REMATCH[2]:-}") || { bad=1 && break; }
			if _cli_config_version_key "$key" >/dev/null; then
				[[ -z "$value" ]] || rows+="version"$'\t'"${key}"$'\t'"${value}"$'\n'
			else
				_cli_site_error "${CLI_CONFIG_FILE}: version \"${key}\" is not known to this docker-env, so it is not used."
			fi
		elif [[ "$section" == "hooks" && "$line" =~ $nested ]]; then
			hook="${BASH_REMATCH[1]}"
			value=$(_cli_config_value "${BASH_REMATCH[2]:-}") || { bad=1 && break; }
			[[ -z "$value" || "$value" == "[]" ]] || { bad=1 && break; }
			case "$hook" in
			post-start | post-import-db | post-create) ;;
			*)
				_cli_site_error "${CLI_CONFIG_FILE}: hook \"${hook}\" is not known to this docker-env, so it is not used."
				hook="?"
				;;
			esac
		elif [[ "$section" == "hooks" && "$hook" == "?" ]]; then
			continue
		elif [[ "$section" == "hooks" && -n "$hook" && "$line" =~ $listed ]]; then
			value=$(_cli_config_value "${BASH_REMATCH[1]}") || { bad=1 && break; }
			# A block of text ("|", ">") is YAML this reader does not have.
			case "$value" in
			"" | "|"* | ">"*) bad=1 && break ;;
			esac
			rows+="hook"$'\t'"${hook}"$'\t'"${value//$'\t'/ }"$'\n'
		elif [[ "$section" == "commands" && "$line" =~ $nested ]]; then
			command="${BASH_REMATCH[1]}"
			# All names start in one column: deeper is a map under a name, not another command.
			indent="${indent:-${line%%[! ]*}}"
			[[ "${line%%[! ]*}" == "$indent" ]] || { bad=1 && break; }
			value=$(_cli_config_value "${BASH_REMATCH[2]:-}") || { bad=1 && break; }
			# YAML's own lists, maps and blocks of text on this line are not read here.
			case "$value" in
			"|"* | ">"* | "["* | "{"*) bad=1 && break ;;
			esac
			rows+="command"$'\t'"${command}"$'\n'
			# One line: the command is done, and a list can not follow.
			if [[ -n "$value" ]]; then
				rows+="commandline"$'\t'"${command}"$'\t'"${value//$'\t'/ }"$'\n'
				command=""
			fi
		elif [[ "$section" == "commands" && -n "$command" && "$line" =~ $listed ]]; then
			value=$(_cli_config_value "${BASH_REMATCH[1]}") || { bad=1 && break; }
			case "$value" in
			"" | "|"* | ">"*) bad=1 && break ;;
			esac
			rows+="commandline"$'\t'"${command}"$'\t'"${value//$'\t'/ }"$'\n'
		elif [[ "$section" == "services" && "$line" =~ $listed ]]; then
			value=$(_cli_config_value "${BASH_REMATCH[1]}") || { bad=1 && break; }
			rows+="service"$'\t'"${value}"$'\n'
		else
			bad=1
			break
		fi
	done <"$file"

	if ((bad)); then
		_cli_site_error "${CLI_CONFIG_FILE}, line ${number}: could not read \"$(_cli_config_trim "$line")\"."
		return 1
	fi
	printf '%s' "$rows" | jq -Rnc '
		reduce (inputs | split("\t")) as $row ({versions: {}};
			if $row[0] == "version" then .versions[$row[1]] = $row[2]
			elif $row[0] == "hook" then .hooks[$row[1]] += [$row[2]]
			elif $row[0] == "command" then .commands[$row[1]] = []
			elif $row[0] == "commandline" then .commands[$row[1]] += [$row[2]]
			elif $row[0] == "services" then .services = []
			elif $row[0] == "service" then .services += [$row[1]]
			else .[$row[0]] = $row[1] end)'
}

# The folder (relative to the site's) can hold a repository of a TYPE site: the site's
# folder ("."), its content folder, or one inside that (a theme).
_cli_config_folder_ok() {
	local folder="$1" type="$2" content
	[[ "$folder" == "." ]] && return 0
	content=$(webui_clone_paths "$type" | head -n 1)
	[[ "$folder" =~ ^[A-Za-z0-9_-][A-Za-z0-9._-]*(/[A-Za-z0-9_-][A-Za-z0-9._-]*)*$ ]] || return 1
	[[ -n "$content" && "$content" != "." && "$folder/" == "$content/"* ]]
}

# cli_config_check JSON: every value is one the create step can take. The file comes from a
# repository somebody else may have written.
cli_config_check() {
	local json="$1" type value
	type=$(jq -r '.type // ""' <<<"$json")
	if [[ -z "$type" ]]; then
		_cli_site_error "${CLI_CONFIG_FILE} has no type, for example \"type: wordpress\"."
		return 1
	fi
	if ! grep -qxF -- "$type" < <(printf '%s\n' "${AVAILABLE_PROJECTS[@]}") || [[ -z "$(webui_clone_paths "$type")" ]]; then
		_cli_site_error "${CLI_CONFIG_FILE}: a site of type \"${type}\" can not be made from a repository."
		return 1
	fi
	value=$(jq -r '.folder // ""' <<<"$json")
	if [[ -n "$value" ]] && ! _cli_config_folder_ok "$value" "$type"; then
		_cli_site_error "${CLI_CONFIG_FILE}: folder \"${value}\" is not one a ${type} site can take from a repository."
		return 1
	fi
	value=$(jq -r '.domain // ""' <<<"$json")
	if [[ -n "$value" ]] && ! is_safe_hostname "$value"; then
		_cli_site_error "${CLI_CONFIG_FILE}: domain \"${value}\" is not a valid address."
		return 1
	fi
	value=$(jq -r '.table_prefix // ""' <<<"$json")
	if [[ -n "$value" ]] && ! database_table_prefix_is_safe "$value"; then
		_cli_site_error "${CLI_CONFIG_FILE}: table_prefix may only have letters, digits and _."
		return 1
	fi
	value=$(jq -r '.multisite // ""' <<<"$json")
	if [[ -n "$value" && "$value" != "true" && "$value" != "false" ]]; then
		_cli_site_error "${CLI_CONFIG_FILE}: multisite is true or false."
		return 1
	fi
	value=$(jq -r '[(.services // [])[] | select(test("^[a-z0-9][a-z0-9_-]*$") | not)][0] // ""' <<<"$json")
	if [[ -n "$value" ]]; then
		_cli_site_error "${CLI_CONFIG_FILE}: \"${value}\" is not a service name."
		return 1
	fi
}

# cli_config_version NAME VALUE: the offered version nearest to VALUE: the same one, else the
# newest of its series ("7.0" or a 7.0.4 that is gone → 7.0.6), else the newest of its major
# version. PHP stops at the series: 8.3 and 8.6 are not the same. Nothing when none fits.
cli_config_version() {
	local family="$1" value="$2" list prefix found
	local -a series=("$value")
	list=$(version_catalog_list "$family")
	if grep -qxF -- "$value" <<<"$list"; then
		printf '%s' "$value"
		return 0
	fi
	[[ "$value" == *.*.* ]] && series+=("${value%.*}")
	[[ "$family" != "php" && "$value" == *.* ]] && series+=("${value%%.*}")
	for prefix in "${series[@]}"; do
		found=$(awk -v p="${prefix}." 'index($0, p) == 1 || $0 "." == p { print; exit }' <<<"$list")
		if [[ -n "$found" ]]; then
			printf '%s' "$found"
			return 0
		fi
	done
}

# cli_config_options JSON: the file as KEY=VALUE options of the create command, one per line.
cli_config_options() {
	local json="$1" name value found type
	type=$(jq -r '.type' <<<"$json")
	while IFS=$'\t' read -r name value; do
		[[ -n "$name" ]] || continue
		found=$(cli_config_version "$name" "$value")
		if [[ -z "$found" ]]; then
			ECHO_WARN_YELLOW "${name} ${value} is not offered: the site uses the default version." >&2
			continue
		fi
		[[ "$found" == "$value" || "$found" == "$value."* ]] ||
			ECHO_WARN_YELLOW "${name} ${value} is not offered: the site uses ${found}." >&2
		printf '%s=%s\n' "$(_cli_config_version_key "$name")" "$found"
	done < <(jq -r '.versions | to_entries[] | [.key, .value] | @tsv' <<<"$json")

	value=$(jq -r '.table_prefix // ""' <<<"$json")
	[[ -n "$value" ]] && webui_clone_has_prefix "$type" && printf 'TABLE_PREFIX=%s\n' "$value"
	# 2 is "yes" in the create options (set_project_args).
	[[ "$(jq -r '.multisite // ""' <<<"$json")" == "true" ]] && webui_clone_has_multisite "$type" && printf 'MULTISITE=2\n'
	jq -r 'if .services then "SERVICES=" + (if .services == [] then "none" else (.services | join(",")) end) else empty end' <<<"$json"
}

# --- docker-env config: writing ----------------------------------------------------------

# The selected site's repository, relative to the site's folder: the one around the current
# folder (a theme's), else the site's or its content folder's (webui_git_repo_dir).
_cli_config_repo_folder() {
	local top site
	site=$(_cli_site_rel "$PROJECT_ROOT_DIR") || return 1
	top=$(git rev-parse --show-toplevel 2>/dev/null) && top=$(_cli_site_rel "$top") || top=""
	if [[ "$top/" != "$site/"* ]]; then
		# docker-env's own repository, or none.
		top=$(webui_git_repo_dir "$PROJECT_ROOT_DIR" "$PROJECT_TYPE") || return 1
		top=$(_cli_site_rel "$top") || return 1
	fi
	top="${top#"$site"}"
	top="${top#/}"
	printf '%s' "${top:-.}"
}

# cli_config_text FOLDER: the file for the selected site.
cli_config_text() {
	local folder="$1" type versions services="null" prefix="" multisite="" domain=""
	local env_file="${PROJECT_DOCKER_DIR}/.env"

	# The old "projects" type is a WordPress site.
	type=$(project_field id "$PROJECT_TYPE") || return 1
	versions=$(instances_versions_from_env "$env_file") || return 1
	if ! services=$(docker_services_json); then
		_cli_site_error "Could not read the services of ${DOMAIN_NAME} from its compose file."
		return 1
	fi
	prefix=$(webui_clone_table_prefix "$type" "$env_file")
	if webui_clone_has_multisite "$type"; then
		multisite=false
		webui_clone_is_multisite "$type" "$env_file" && multisite=true
	fi
	get_domain_default_name
	[[ "$DOMAIN_FULL" == "$DOMAIN_NAME_DEFAULT" ]] || domain="$DOMAIN_FULL"

	jq -nr --arg type "$type" --arg name "$DOMAIN_NAME" --arg domain "$domain" --arg folder "$folder" \
		--arg prefix "$prefix" --arg multisite "$multisite" --argjson versions "$versions" --argjson services "$services" '
		{PHP_VERSION: "php", WP_VERSION: "wordpress", NODE_VERSION: "node", NEXTJS_VERSION: "nextjs", DIRECTUS_VERSION: "directus"} as $names
		| [$versions | to_entries[] | select($names[.key]) | "  \($names[.key]): \"\(.value)\""] as $lines
		| [$services[] | select(.extra) | "  - \(.name)"] as $extra
		| "# This site in docker-env. Make the same one: docker-env create --from <this repository>",
			"type: \($type)",
			"name: \($name)",
			(if $domain != "" then "domain: \($domain)" else empty end),
			"# Where this repository is in the site\u0027s folder",
			"folder: \($folder)",
			(if $lines != [] then "versions:", $lines[] else empty end),
			(if $prefix != "" then "table_prefix: \($prefix)" else empty end),
			(if $multisite != "" then "multisite: \($multisite)" else empty end),
			(if $extra != [] then "services:", $extra[] else "services: []" end)'
}

# The hooks and commands of FILE as they are written there, with the comments above, inside and
# at the end of them: they are yours, not something the site can tell, so docker-env config
# keeps them. After them, an indented comment is still theirs; another one is the next key's.
_cli_config_own_text() {
	awk '
		/^(hooks|commands):/ { on = 1; printf "%s", held; held = ""; print; next }
		/^[A-Za-z_]/ { on = 0; held = ""; next }
		on && /^[[:space:]]+#/ { printf "%s", held; held = ""; print; next }
		/^[[:space:]]*(#.*)?$/ { held = held $0 "\n"; next }
		on { printf "%s", held; held = ""; print }
		END { if (on) printf "%s", held }
	' "$1"
}

# config [--force]
cli_config() {
	local force=0 folder text file shown

	case "${1:-}" in
	"") ;;
	--force) force=1 ;;
	*)
		_cli_site_error "Usage, in a site's folder: docker-env config [--force]"
		return 1
		;;
	esac

	cli_site_select || return 1
	load_system_modules
	docker_compose_version

	folder=$(webui_clone_paths "$PROJECT_TYPE" | head -n 1)
	if [[ -z "$folder" ]]; then
		_cli_site_error "docker-env config does not work for $(project_field label) sites yet."
		return 1
	fi
	if ! folder=$(_cli_config_repo_folder); then
		[[ "$(webui_clone_paths "$PROJECT_TYPE" | head -n 1)" == "." ]] && folder="" || folder="/$(webui_clone_paths "$PROJECT_TYPE" | head -n 1)"
		_cli_site_error "${DOMAIN_NAME} has no Git repository yet. Make one first, for example: git init \"${PROJECT_ROOT_DIR}${folder}\""
		return 1
	fi
	if ! _cli_config_folder_ok "$folder" "$PROJECT_TYPE"; then
		_cli_site_error "The repository in ${folder} is not in the site's content folder, so a site can not be made from it."
		return 1
	fi

	text=$(cli_config_text "$folder") || return 1
	file="${PROJECT_ROOT_DIR}/${folder}/${CLI_CONFIG_FILE}"
	[[ "$folder" == "." ]] && file="${PROJECT_ROOT_DIR}/${CLI_CONFIG_FILE}"
	shown="${file#"${PROJECT_ROOT_DIR}"/}"
	if [[ -f "$file" ]]; then
		if grep -qE '^(hooks|commands):' "$file"; then
			text+=$'\n'"$(_cli_config_own_text "$file")"
		fi
		if [[ "$(cat "$file")" == "$text" ]]; then
			ECHO_SUCCESS "${shown} is up to date"
			return 0
		fi
		if ((!force)); then
			diff "$file" - <<<"$text" || true
			_cli_site_error "${shown} is different from the site (< the file, > the site). Replace it with: docker-env config --force"
			return 1
		fi
	fi
	printf '%s\n' "$text" >"$file" || return 1
	ECHO_SUCCESS "Saved ${shown}"
	printf '%s\n' "$text"
	ECHO_TEXT "Commit it. Then, on another computer: docker-env create --from <the repository's address>"
}

# --- docker-env create --from: making the site -------------------------------------------

# The nearest folder with a .docker-env.yml, from the current one up.
cli_config_find() {
	local dir="$PWD"
	while [[ -n "$dir" && "$dir" != "/" ]]; do
		if [[ -f "$dir/$CLI_CONFIG_FILE" ]]; then
			printf '%s' "$dir"
			return 0
		fi
		dir="${dir%/*}"
	done
	return 1
}

# Clones URL into DIR. An HTTPS address of github.com or gitlab.com uses the saved token; if
# that fails, or there is none, git signs in as it does in your terminal.
_cli_config_clone() {
	local url="$1" dir="$2" token="" provider user="x-access-token"
	webui_git_parse_url "$url"
	if [[ "$WEBUI_GIT_PROTO" == "https" ]]; then
		provider=$(webui_git_provider "$WEBUI_GIT_HOST")
		token=$(webui_git_token "$provider") || token=""
		[[ "$provider" == "gitlab" ]] && user="oauth2"
	fi
	if [[ -n "$token" ]]; then
		git_with_token "$token" "$user" -c credential.helper= clone -- "$url" "$dir" && return 0
		rm -rf "$dir"
		ECHO_WARN_YELLOW "The saved token did not work here. Trying without it..."
	fi
	git clone -- "$url" "$dir"
}

# _cli_config_put FROM TO replace|overlay [NAMES...]: copies FROM's content into TO. NAMES at
# the top of either are neither copied nor removed.
_cli_config_put() {
	local from="$1" to="$2" mode="$3" name
	local -a excludes=() keep=()
	shift 3
	for name in "$@"; do
		excludes+=("--exclude=./${name}")
		keep+=(! -name "$name")
	done
	mkdir -p "$to" || return 1
	if [[ "$mode" == "replace" ]]; then
		find "$to" -mindepth 1 -maxdepth 1 ${keep[@]+"${keep[@]}"} -exec rm -rf {} + || return 1
	fi
	COPYFILE_DISABLE=1 tar -C "$from" ${excludes[@]+"${excludes[@]}"} -cf - . | tar -C "$to" -xf -
}

# cli_config_copy REPO ROOT TYPE FOLDER: the repository REPO into the new site at ROOT.
#
# A starter app (PHP, Next.js) is replaced: its pages would mix with the repository's. In the
# other types what the repository does not have stays: it is what .gitignore usually leaves
# out (vendor, WordPress core, uploads) and the default theme, which the new site runs on.
# The docker folder is this computer's (names, ports, passwords): never the repository's.
cli_config_copy() {
	local repo="$1" root="$2" type="$3" folder="$4" content docker mode="overlay"
	local -a skip=(node_modules .next)

	content=$(webui_clone_paths "$type" | head -n 1)
	docker=$(project_field compose "$type") || return 1
	[[ "$type" == "php" || "$type" == "nextjs" ]] && mode="replace"
	# Bedrock's .env has the new site's own address and keys.
	[[ "$type" == "bedrock" ]] && skip+=(.env)

	if [[ "$folder" != "." && "$folder" != "$content" ]]; then
		_cli_config_put "$repo" "$root/$folder" replace node_modules
		return
	fi
	if [[ "$folder" == "." ]]; then
		if [[ -L "$repo/$content" ]]; then
			ECHO_ERROR "${content} is a link in the repository, not a folder."
			return 1
		fi
		if [[ "$content" == "." ]]; then
			_cli_config_put "$repo" "$root" "$mode" "$docker" "${skip[@]}"
			return
		fi
		_cli_config_put "$repo" "$root" overlay "$docker" "$content" || return 1
		[[ -d "$repo/$content" ]] || return 0
		repo="$repo/$content"
	fi
	# The starter's lock file does not fit the repository's composer.json.
	if [[ -f "$repo/composer.json" && ! -f "$repo/composer.lock" ]]; then
		rm -f "${root:?}/${content:?}/composer.lock"
	fi
	_cli_config_put "$repo" "$root/$content" "$mode" "${skip[@]}"
}

# What the copied files need before the site runs them. In a subshell: selecting the site
# loads its settings. A failure here is the project's own (a private package, a missing key),
# so the site stays.
_cli_config_finish() (
	local name="$1" type="$2"
	webui_select_project "$name" || return 1
	case "$type" in
	bedrock)
		[[ -f "$PROJECT_ROOT_DIR/app/composer.json" ]] || return 0
		ECHO_YELLOW "Installing the Composer packages..."
		docker exec -i -e COMPOSER_ALLOW_SUPERUSER=1 -e XDEBUG_MODE=off "$DOCKER_CONTAINER_APP" composer install --no-interaction
		;;
	php)
		[[ -f "$PROJECT_ROOT_DIR/app/composer.json" ]] || return 0
		php_composer_install
		;;
	# The packages are installed in the image: build it again from the repository's package.json.
	# Hooks come after this step (_cli_config_hooks).
	nextjs) DOCKER_ENV_HOOKS=0 _webui_clone_cli rebuild "$name" ;;
	directus) DOCKER_ENV_HOOKS=0 _webui_clone_cli restart "$name" ;;
	esac
)

# The repository's hooks for a new site that runs: post-create once, then its first post-start.
_cli_config_hooks() (
	local status=0
	webui_select_project "$1" || return 1
	site_hooks_run post-create || status=1
	site_hooks_run post-start || true
	return "$status"
)

# cli_config_create REPO [NAME] [DOMAIN]: makes the site from the files in REPO.
cli_config_create() {
	local repo="$1" name="${2:-}" domain="${3:-}" file="$1/$CLI_CONFIG_FILE"
	local json type folder old_name old_full new_full root line status=0
	local -a options=()

	if [[ ! -f "$file" || -L "$file" ]]; then
		_cli_site_error "There is no ${CLI_CONFIG_FILE} in the repository. Make it in the site's folder with: docker-env config"
		return 1
	fi
	json=$(cli_config_parse "$file") || return 1
	cli_config_check "$json" || return 1
	type=$(jq -r '.type' <<<"$json")
	old_name=$(jq -r '.name // ""' <<<"$json")

	# Another name gets that name's default address, unless --domain says otherwise.
	[[ -n "$domain" || (-n "$name" && "$name" != "$old_name") ]] || domain=$(jq -r '.domain // ""' <<<"$json")
	name=$(printf '%s' "${name:-$old_name}" | tr '[:upper:]' '[:lower:]' | tr '_' '-' | cut -d . -f 1)
	if ! is_safe_hostname "$name"; then
		_cli_site_error "The new site needs a name: docker-env create --from … --name blog"
		return 1
	fi
	if [[ -n "$(instances_line "$name")" ]]; then
		_cli_site_error "A site named ${name} already exists. Pick another name with --name."
		return 1
	fi
	if [[ -n "$domain" && -n "$(instances_line "$domain" domain_full)" ]]; then
		_cli_site_error "Another site already uses ${domain}. Pick another address with --domain."
		return 1
	fi

	folder=$(jq -r '.folder // ""' <<<"$json")
	if [[ -z "$folder" ]]; then
		folder=$(webui_clone_paths "$type" | head -n 1)
		[[ -d "$repo/$folder" ]] && folder="."
	fi

	while IFS= read -r line; do
		[[ -n "$line" ]] && options+=("$line")
	done < <(cli_config_options "$json")
	[[ -n "$domain" ]] && options+=("DOMAIN=${domain}")

	ECHO_YELLOW "Creating ${name} (${type}) with ${options[*]:-default versions}..."
	if ! _webui_clone_cli create "$type" "$name" ${options[@]+"${options[@]}"}; then
		ECHO_ERROR "Could not create ${name}."
		# A site whose install step failed is kept, without the repository's files.
		[[ -z "$(instances_line "$name")" ]] || ECHO_INFO "Delete the unfinished ${name} before you try again (3 Sites, the site, Delete)."
		return 1
	fi

	new_full=$(instances_get domain_full "$name") || new_full=""
	root="${ENV_DIR}/${type}/${new_full}"
	ECHO_YELLOW "Copying the repository's files..."
	if [[ -z "$new_full" || ! -d "$root" ]] || ! cli_config_copy "$repo" "$root" "$type" "$folder"; then
		ECHO_ERROR "Copying failed. Removing the unfinished ${name}..."
		_webui_clone_cli delete "$name" >/dev/null 2>&1 || ECHO_WARN_YELLOW "Remove ${name} by hand: it is only partly made."
		return 1
	fi
	if [[ "$type" == "nextjs" && -n "$old_name" ]]; then
		# The address in next.config (allowedDevOrigins) becomes the new one.
		old_full=$(jq -r --arg default "dev.${old_name}.local" '.domain // $default' <<<"$json")
		for line in "$root"/next.config.*; do
			[[ "$old_full" != "$new_full" && -f "$line" ]] && sed_inplace "s|${old_full//./\\.}|${new_full}|g" "$line"
		done
	fi

	if ! _cli_config_finish "$name" "$type"; then
		ECHO_ERROR "${name} is made, but its packages did not install or it did not start (see above)."
		case "$type" in
		bedrock | php) ECHO_INFO "Fix the cause, then run in ${root}/app: docker-env composer install" ;;
		*) ECHO_INFO "Fix the cause in ${root}, then rebuild the site (3 Sites, the site, Rebuild)." ;;
		esac
		return 1
	fi
	_cli_config_hooks "$name" || status=1
	ECHO_SUCCESS "Created ${name}: https://${new_full}"
	((!status)) || ECHO_WARN_YELLOW "Its post-create hooks did not finish (see above). Run the ones that are left yourself: they do not run again."
	[[ "$folder" == "." ]] || root="${root}/${folder}"
	ECHO_TEXT "The repository is in ${root}"
	case "$type" in
	wordpress | bedrock | directus)
		ECHO_TEXT "Its database is new. To use another one, run there: docker-env db import dump.sql"
		;;
	esac
	return "$status"
}

# cli_create_from ADDRESS|FOLDER [NAME] [DOMAIN]
cli_create_from() {
	local from="$1" tmp status=0

	if [[ -d "$from" ]]; then
		from=$(cd "$from" && pwd) || return 1
		if [[ -f "$from/.git" ]]; then
			_cli_site_error "${from} is a Git worktree or submodule: its history is in another folder. Give the repository's address instead."
			return 1
		fi
		cli_config_create "$from" "${2:-}" "${3:-}"
		return
	fi
	if ! is_https_or_git_url "$from" && [[ "$from" != ssh://* ]]; then
		_cli_site_error "\"$(webui_git_display_url "$from")\" is not a folder, and not an https://, ssh:// or git@ address."
		return 1
	fi

	tmp=$(mktemp -d "${TMPDIR:-/tmp}/docker-env-repo.XXXXXX") || return 1
	ECHO_YELLOW "Cloning $(webui_git_display_url "$from")..."
	if _cli_config_clone "$from" "$tmp/repo"; then
		cli_config_create "$tmp/repo" "${2:-}" "${3:-}" || status=$?
	else
		_cli_site_error "Could not clone $(webui_git_display_url "$from")."
		status=1
	fi
	rm -rf "$tmp"
	return "$status"
}
