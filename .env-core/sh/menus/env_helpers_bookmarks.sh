#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# Helpers → Bookmarks: the bookmarks of the Web UI's Bookmarks page, kept in data/bookmarks.json
# (webui/lib/bookmarks.js describes the file). Open one, add one, remove one.
# Bash 3.2 compatible (macOS /bin/bash): no mapfile, no associative arrays.

bookmarks_file() {
	printf '%s' "${FILE_BOOKMARKS:-${DIR_DATA}/bookmarks.json}"
}

# One line per bookmark, in order: <favorite 0|1><TAB><name><TAB><url><TAB><group>
# (files from before favorites marked them with "pinned": true)
bookmarks_rows() {
	local file
	file=$(bookmarks_file)
	[[ -f "$file" ]] || return 0
	jq -r '(.favorites // [.bookmarks[]? | select(.pinned == true) | "bookmark:\(.id)"]) as $fav
		| .bookmarks[]? | select(.url? and .id?) | . as $bookmark
		| [(if any($fav[]; . == "bookmark:\($bookmark.id)") then "1" else "0" end), (.name // .url), .url, (.group // "")] | @tsv' \
		"$file" 2>/dev/null || true
}

# The address a typed bookmark means: http:// added when there is no scheme. Empty when it
# is not an http(s) address.
bookmarks_clean_url() {
	local url="$1"
	url="${url#"${url%%[![:space:]]*}"}"
	url="${url%"${url##*[![:space:]]}"}"
	[[ -z "$url" ]] && return 0
	[[ "$url" =~ ^[A-Za-z][A-Za-z0-9+.-]*:// ]] || url="http://${url}"
	# A host name or [IPv6], an optional port, then an optional path.
	if [[ "$url" =~ ^https?://([A-Za-z0-9.-]+|\[[0-9A-Fa-f:]+\])(:[0-9]{1,5})?([/?#][^[:space:]]*)?$ ]]; then
		printf '%s' "$url"
	fi
}

# bookmarks_add <url> [name] [group]: appended to the list, not a favorite (star it in the Web UI).
bookmarks_add() {
	local url name group file tmp current
	url=$(bookmarks_clean_url "$1")
	name="${2:-}"
	group="${3:-}"
	if [[ -z "$url" ]]; then
		ECHO_ERROR "Not an http:// or https:// address: ${1:-}"
		return 1
	fi
	if [[ -z "$name" ]]; then
		name="${url#*://}"
		name="${name%%/*}"
	fi
	file=$(bookmarks_file)
	current='{}'
	if [[ -f "$file" ]] && jq -e 'type == "object"' "$file" >/dev/null 2>&1; then
		current=$(cat "$file")
	fi
	mkdir -p "$(dirname "$file")"
	tmp="${file}.tmp.$$"
	if ! printf '%s' "$current" | jq --arg name "${name:0:60}" --arg url "$url" --arg group "${group:0:40}" --arg salt "$RANDOM" '
		(.bookmarks // []) as $bookmarks
		| ($name | ascii_downcase | gsub("[^a-z0-9]+"; "-") | gsub("^-+|-+$"; "") | .[0:40]) as $slug
		| (if $slug == "" then "bookmark" else $slug end) as $base
		| (if ([$bookmarks[].id] | index($base)) == null and ($base | startswith("site") | not) then $base else "\($base)-\($salt)" end) as $id
		| .bookmarks = $bookmarks + [{ id: $id, name: $name, url: $url, group: $group, container: "" }]
	' >"$tmp" 2>/dev/null; then
		rm -f "$tmp"
		ECHO_ERROR "Could not save the bookmark"
		return 1
	fi
	mv "$tmp" "$file"
	ECHO_SUCCESS "Added ${name}: ${url}"
}

# bookmarks_remove <number>: the bookmark at that place (1 = first).
bookmarks_remove() {
	local index="$1" file tmp
	file=$(bookmarks_file)
	[[ "$index" =~ ^[0-9]+$ && "$index" -ge 1 && -f "$file" ]] || return 1
	[[ "$index" -le "$(jq '.bookmarks // [] | length' "$file" 2>/dev/null || echo 0)" ]] || return 1
	tmp="${file}.tmp.$$"
	if jq --argjson at "$((index - 1))" '
		(.bookmarks[$at].id // "") as $id
		| .bookmarks |= (to_entries | map(select(.key != $at)) | map(.value))
		| if $id != "" and .opens then .opens |= del(.[$id]) else . end
		| if $id != "" and .favorites then .favorites |= map(select(. != "bookmark:\($id)")) else . end
	' "$file" >"$tmp" 2>/dev/null; then
		mv "$tmp" "$file"
	else
		rm -f "$tmp"
		return 1
	fi
}

bookmarks_open_url() {
	local url="$1"
	ECHO_INFO "$url"
	if [[ "${OSTYPE:-}" == darwin* ]]; then
		open "$url" >/dev/null 2>&1 || true
	elif command -v xdg-open >/dev/null 2>&1; then
		xdg-open "$url" >/dev/null 2>&1 || true
	fi
}

# Prints the numbered list; sets BOOKMARKS_URLS (newline separated) and BOOKMARKS_COUNT.
bookmarks_print() {
	local favorite name url group mark line
	BOOKMARKS_URLS=""
	BOOKMARKS_COUNT=0
	while IFS=$'\t' read -r favorite name url group; do
		[[ -z "$url" ]] && continue
		BOOKMARKS_COUNT=$((BOOKMARKS_COUNT + 1))
		BOOKMARKS_URLS="${BOOKMARKS_URLS}${url}"$'\n'
		mark=""
		[[ "$favorite" == "1" ]] && mark="★ "
		line="[${BOOKMARKS_COUNT}] ${mark}${name}  ${url}"
		[[ -n "$group" ]] && line="${line}  (${group})"
		ECHO_GREEN "$line"
	done <<EOF
$(bookmarks_rows)
EOF
}

env_helpers_bookmarks_menu() {
	local choice url name group yn

	if ! command -v jq >/dev/null 2>&1; then
		ECHO_ERROR "Bookmarks needs jq. Install it (brew install jq) and try again."
		return 1
	fi

	while true; do
		EMPTY_LINE
		ECHO_CYAN "==== Bookmarks ==="
		ECHO_YELLOW "[0] Return to the previous menu"
		bookmarks_print
		[[ $BOOKMARKS_COUNT -eq 0 ]] && ECHO_TEXT "No bookmarks yet. Add one here or on the Web UI's Bookmarks page."
		ECHO_YELLOW "[a] Add a bookmark   [r] Remove a bookmark"

		choice=$(GET_USER_INPUT "select_one_of")

		case "$choice" in
		0)
			return 0
			;;
		a | A)
			url=$(GET_USER_INPUT "enter" "Address (e.g. localhost:8096): ")
			[[ -z "$url" ]] && continue
			name=$(GET_USER_INPUT "enter" "Name [default: the host]: ")
			group=$(GET_USER_INPUT "enter" "Group [optional]: ")
			bookmarks_add "$url" "$name" "$group" || true
			;;
		r | R)
			choice=$(GET_USER_INPUT "enter" "Number of the bookmark to remove: ")
			if [[ ! "$choice" =~ ^[0-9]+$ || "$choice" -lt 1 || "$choice" -gt $BOOKMARKS_COUNT ]]; then
				ECHO_RED "No bookmark with that number."
				continue
			fi
			url=$(printf '%s' "$BOOKMARKS_URLS" | sed -n "${choice}p")
			yn=$(GET_USER_INPUT "question" "Remove ${url}?" "n")
			if [[ "$yn" =~ ^[Yy]$ ]]; then
				bookmarks_remove "$choice" && ECHO_SUCCESS "Removed." || ECHO_ERROR "Could not remove it."
			fi
			;;
		*)
			if [[ "$choice" =~ ^[0-9]+$ && "$choice" -ge 1 && "$choice" -le $BOOKMARKS_COUNT ]]; then
				bookmarks_open_url "$(printf '%s' "$BOOKMARKS_URLS" | sed -n "${choice}p")"
			else
				ECHO_RED "Invalid option. Try again."
			fi
			;;
		esac
	done
}
