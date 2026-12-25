#!/bin/bash

# Windows: Git Bash and WSL2, with the Windows programs stubbed. CI also runs this file in a
# real Git Bash. SC2329: the stubs are called by the code under test.
# SC2030/SC2031: the subshells are meant.
# shellcheck disable=SC2329,SC2030,SC2031

unit_source "core/core_helpers.sh"
unit_source "core/core_security.sh"
unit_source "core/core_windows.sh"
unit_source "core/core_notice.sh"
unit_source "core/core_alias.sh"
unit_source "core/env_settings/core_env_settings.sh"
unit_source "system/nginx/nginx_hosts_file.sh"
unit_source "system/webui/webui_hosts.sh"
unit_source "project/tools/services/services.sh"
unit_source "project/tools/zip/zip_project.sh"

# The jq of this computer, through the wrapper in Git Bash.
assert_eq "/var/www/html|a|b" "$(jq -rn --arg p /var/www/html '$p, "a", "b"' | tr '\n' '|' | sed 's/|$//')" "jq keeps paths and ends lines with LF"

win_dir="$UNIT_TMP/windows"
win_hosts="$win_dir/System32/drivers/etc/hosts"
mkdir -p "$win_dir/bin" "$(dirname "$win_hosts")"
for win_exe in docker jq winpty; do
	printf '#!/bin/bash\nprintf "%%s\\r\\n" "%s conv=${MSYS_NO_PATHCONV:-0} $*"\n' "$win_exe" >"$win_dir/bin/$win_exe"
	chmod +x "$win_dir/bin/$win_exe"
done

# win_git_bash / win_wsl <command>...: runs it as if in that shell.
win_git_bash() (
	PATH="$win_dir/bin:$PATH"
	unset WSL_DISTRO_NAME
	uname() { echo "MINGW64_NT-10.0-26100"; }
	cygpath() {
		if [[ "$1" == "-u" ]]; then echo "$win_dir"; else echo "C:$2"; fi
	}
	"$@"
)
win_wsl() (
	export WSL_DISTRO_NAME="Ubuntu"
	uname() { echo "Linux"; }
	wslpath() { echo "$win_dir"; }
	"$@"
)
win_reset() { printf '127.0.0.1 localhost\r\n127.0.0.1 dev.old.local dev.old.local.mail\r\n# dev.blog.local\r\n' >"$win_hosts"; }

assert_true "Git Bash is a Windows computer" win_git_bash is_windows_computer
[[ -e /.dockerenv ]] || assert_true "WSL is a Windows computer" win_wsl is_windows_computer
win_linux() (
	unset WSL_DISTRO_NAME
	uname() { echo "Linux"; }
	is_windows_computer
)
assert_false "Linux is not a Windows computer" win_linux

win_reset
# Paths inside containers stay, paths on this computer become Windows ones.
win_out() { win_git_bash "$@" | tr -d '\r'; }
assert_eq "docker conv=1 exec -w /var/www/html blog ls /etc" "$(win_out _windows_docker exec -w /var/www/html blog ls /etc)" "container paths are kept"
assert_eq "docker conv=1 cp C:/c/dump.sql blog:/tmp/dump.sql" "$(win_out _windows_docker cp /c/dump.sql blog:/tmp/dump.sql)" "docker cp gets the Windows path"
assert_eq "docker conv=0 compose --project-directory /c/site up -d" "$(win_out _windows_docker compose --project-directory /c/site up -d)" "Git Bash converts compose paths"
assert_eq "docker conv=1 exec -it blog sh" "$(win_out _windows_docker exec -it blog sh)" "no winpty without a terminal"
assert_eq "jq conv=1 -r --arg p /var/www --slurpfile s C:/c/s.json .x C:${win_hosts}" \
	"$(win_git_bash _windows_jq -r --arg p /var/www --slurpfile s /c/s.json .x "$win_hosts")" "jq gets Windows paths for files only, and no CR is left"

# The hosts file, written directly (a terminal opened as administrator).
win_reset
DOMAIN_FULL="dev.blog.local" HOST_EXTRA="dev.blog.local.mail"
assert_true "a site is added" win_git_bash windows_hosts_site add
assert_eq "127.0.0.1 localhost|127.0.0.1 dev.old.local dev.old.local.mail|# dev.blog.local|127.0.0.1 dev.blog.local dev.blog.local.mail|" \
	"$(tr -d '\r' <"$win_hosts" | tr '\n' '|')" "the other lines stay"
assert_true "a site is removed" win_git_bash windows_hosts_site rem
DOMAIN_FULL="dev.old.local"
assert_true "a name before CRLF is found" _hosts_has_token "$win_hosts" "dev.old.local.mail"
assert_eq "" "$(win_git_bash notice_windows_host add)" "no notice when the line is there"
win_git_bash windows_hosts_site rem >/dev/null
assert_contains "$(win_git_bash notice_windows_host add)" "127.0.0.1 dev.old.local" "the line to add by hand is shown"
assert_false "a value that is not a host name never reaches the script" win_git_bash windows_hosts_update "a'; b"
assert_false "nor does such a line" win_git_bash windows_hosts_update "a.local" "127.0.0.1 a.local'; b"

# An extra service's name joins the site's line.
win_reset
DOMAIN_FULL="dev.old.local"
win_git_bash site_services_hosts_add_windows "dev.old.local.minio" >/dev/null
assert_contains "$(cat "$win_hosts")" "127.0.0.1 dev.old.local dev.old.local.mail dev.old.local.minio" "a service host is added to the site's line"

# Not an administrator: the change goes through PowerShell, and a refusal is reported.
win_refused() {
	_hosts_without_token() { return 1; }
	_windows_run_as_admin() { printf '%s' "$1" >"$win_dir/script.ps1"; }
	windows_hosts_update "dev.new.local" "127.0.0.1 dev.new.local"
}
assert_false "a refused permission is a failure" win_git_bash win_refused >/dev/null
assert_contains "$(cat "$win_dir/script.ps1")" "127.0.0.1 dev.new.local" "the script adds the line"

# The PowerShell script itself, where PowerShell is installed (CI has it).
if command -v pwsh >/dev/null 2>&1; then
	win_root="$win_dir"
	if command -v cygpath >/dev/null 2>&1; then win_root=$(cygpath -m "$win_dir"); fi
	win_reset
	win_script=$(_windows_hosts_script "dev.old.local" "127.0.0.1 dev.new.local")
	pwsh -NoProfile -NonInteractive -Command "${win_script//\$env:SystemRoot/"'$win_root'"}"
	assert_eq "127.0.0.1 localhost|# dev.blog.local|127.0.0.1 dev.new.local|" "$(tr -d '\r' <"$win_hosts" | tr '\n' '|')" "PowerShell replaces a line"
	unset win_root win_script
fi

# Git Bash gets the docker-env command, also when an older version only said so.
win_alias() (
	HOME="$win_dir/home" OSTYPE="windows" FILE_SETTINGS="$win_dir/settings.log" ALIAS_CMD="docker-env"
	mkdir -p "$HOME"
	echo "ALIAS_CMD=docker-env" >"$FILE_SETTINGS"
	add_alias >/dev/null
	add_alias >/dev/null
	grep -c "^alias docker-env=" "$HOME/.bashrc"
)
assert_eq "1" "$(win_alias)" "the command is added to .bashrc once"

# Archiving deletes the site afterwards, so it needs zip (Git Bash has none).
win_zip() (
	PROJECT_ROOT_DIR="$win_dir/site"
	mkdir -p "$PROJECT_ROOT_DIR/node_modules"
	get_existing_domains() { :; }
	command() { [[ "$*" != "-v zip" ]] && builtin command "$@"; }
	zip_project >/dev/null 2>&1
	echo "$? $(ls "$PROJECT_ROOT_DIR")"
)
assert_eq "1 node_modules" "$(win_zip)" "without zip the site is left as it is"

unset -f win_git_bash win_wsl win_linux win_out win_reset win_refused win_alias win_zip
unset win_dir win_hosts win_exe DOMAIN_FULL HOST_EXTRA
