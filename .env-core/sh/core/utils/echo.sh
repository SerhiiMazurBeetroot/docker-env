#!/bin/bash

EMPTY_LINE() {
	ECHO_TEXT ""
}

ECHO_TEXT() {
	echo -e "${1}"
}

ECHO_KEY_VALUE() {
	local key=${1:-}
	local value=${2:-}
	echo -e "${WHITE}${key} ${GREEN}${value} ${NC}"
}

ECHO_CYAN() {
	echo -e "${CYAN}${1} ${NC}"
}

ECHO_YELLOW() {
	echo -e "${YELLOW}${1} ${NC}"
}

ECHO_GREEN() {
	echo -e "${GREEN}${1} ${NC}"
}

ECHO_RED() {
	echo -e "${RED}${1} ${NC}"
}

ECHO_INFO() {
	EMPTY_LINE
	echo -e "➤ ${CYAN}${1} ${NC}"
}

ECHO_NOTE() {
	EMPTY_LINE
	echo -e "ℹ️ ${LIGHTGRAY}${1} ${NC}"
}

ECHO_LOGO() {
	echo -e "${BLUE}${1} ${NC}"
}

ECHO_ENTER() {
	EMPTY_LINE
	echo -e "✍️ ${YELLOW} ${1} ${NC}"
}

ECHO_ATTENTION() {
	EMPTY_LINE
	echo -e "⚠️ ${RED} ${1} ${NC}"
	EMPTY_LINE
}

ECHO_SUCCESS() {
	echo -e "✅ ${GREEN}[SUCCESS]" "${NC}""${1}"
	EMPTY_LINE
	if [[ -n "${DOMAIN_NAME:-}" ]] && declare -F clear_site_notice >/dev/null 2>&1; then
		clear_site_notice "$DOMAIN_NAME" "${DIAG_ACTION:-ok}"
	fi
}

ECHO_WARN_YELLOW() {
	echo -e "📦 ${YELLOW}[WARNING]" "${NC}""${1}"
	EMPTY_LINE
}

ECHO_WARN_RED() {
	EMPTY_LINE
	echo -e "📦 \033[0;101m[WARNING]${RED}" "${1}""${NC}"
	EMPTY_LINE
}

ECHO_ERROR() {
	EMPTY_LINE
	echo -e "🛑 \033[0;101m[ERROR]${RED}" "${1}""${NC}"
	EMPTY_LINE
	if declare -F record_diagnostic >/dev/null 2>&1; then
		record_diagnostic "${1:-Error}" "${DIAG_ACTION:-cli}" "${DOMAIN_NAME:-}"
	fi
}

# The name the user typed belongs to a site that already exists. Nothing failed on
# that site, so report the clash without DOMAIN_NAME: otherwise ECHO_ERROR records it
# as that site's notice and the Web UI card shows "Site already exists" until the
# site's next successful action.
echo_site_exists() {
	local name="${1:-${DOMAIN_NAME:-}}"
	DOMAIN_NAME="" ECHO_ERROR "Site ${name:+$name }already exists"
}

GET_USER_INPUT() {
	local prompt_type=${1:-}      # required
	local msg=${2:-}              # optional, default empty string
	local default_choice=${3:-}   # optional
	local choice

	if [[ ${TEST_RUNNING:-0} -eq 1 || ${CLI_NONINTERACTIVE:-0} -eq 1 ]]; then
		choice="${default_choice:-}"
	else
		case $prompt_type in
		'select_one_of')
			read -rp "$(ECHO_YELLOW "Please select one of:")" choice
			;;
		'question')
			# The capital letter is the answer Enter gives (see ask_yes_no).
			local hint="y/n"
			case "$default_choice" in
			y) hint="Y/n" ;;
			n) hint="y/N" ;;
			esac
			read -rp "$(ECHO_YELLOW "❓ $msg") [${hint}] " choice
			;;
		'enter')
			read -rp "$(ECHO_ENTER "$msg")" choice
			;;
		*) # Default case
			read -rp "$(ECHO_YELLOW "$msg")" choice
			;;
		esac
	fi

	echo "$choice"
}

# Asks a yes/no question. Returns 0 for yes, 1 for no.
#   ask_yes_no "Delete this snapshot?"       # Enter means no
#   ask_yes_no "Export ${DOMAIN_NAME}?" y     # Enter means yes
# y/yes and n/no in any case; an empty answer is the default ("n" unless given). Anything
# else asks again. Tests and the Web UI (TEST_RUNNING / CLI_NONINTERACTIVE) get the
# default without a prompt, and a closed stdin reads as empty, so the loop always ends.
ask_yes_no() {
	local question="${1:-}"
	local default_answer="${2:-n}"
	local answer

	[[ "$default_answer" == "y" ]] || default_answer="n"

	while true; do
		answer=$(GET_USER_INPUT "question" "$question" "$default_answer") || answer=""
		answer="${answer:-$default_answer}"
		case "$answer" in
		[Yy] | [Yy][Ee][Ss]) return 0 ;;
		[Nn] | [Nn][Oo]) return 1 ;;
		*) ECHO_RED "Please answer y or n." ;;
		esac
	done
}
