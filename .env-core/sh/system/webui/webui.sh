#!/bin/bash

# shellcheck disable=SC1091
source "${ENV_DIR}/.env-core/sh/common.sh"

# Command router for webui_cli.sh.
# Handlers live in the sibling scripts in this directory. load_system_modules
# sources every *.sh here, so this file only dispatches.

webui_dispatch() {
	local cmd="${1:-}"

	case "$cmd" in
	list)
		webui_list_projects
		;;
	types|catalog)
		webui_list_types
		;;
	create)
		webui_create_project "${@:2}"
		;;
	delete)
		webui_delete_project "${2:-}"
		;;
	start)
		webui_start_project "${2:-}"
		;;
	stop)
		webui_stop_project "${2:-}"
		;;
	restart)
		webui_restart_project "${2:-}"
		;;
	rebuild)
		webui_rebuild_project "${2:-}"
		;;
	install)
		webui_install_project "${2:-}"
		;;
	bulk)
		webui_bulk_projects "${2:-}" "${3:-}"
		;;
	hosts)
		webui_hosts_extras "${2:-}" "${3:-}"
		;;
	system)
		webui_system_action "${2:-}" "${3:-}"
		;;
	service)
		webui_compose_service "${2:-}" "${3:-}" "${4:-}"
		;;
	db)
		webui_database "${2:-}" "${3:-}" "${4:-}" "${5:-}"
		;;
	xdebug)
		# Xdebug per site: xdebug info | set <domain> [on|off] (webui_xdebug.sh).
		webui_xdebug "${2:-}" "${3:-}" "${4:-}"
		;;
	limits)
		# CPU and memory limits per site: limits info | set <domain> [cpus=N] [memory=2g] (webui_limits.sh).
		webui_limits "${@:2}"
		;;
	services)
		# Extra services per site: services info | set <domain> [<id> on|off] (webui_services.sh).
		webui_services "${@:2}"
		;;
	commands)
		# The sites' own commands: commands list | run <domain> <name> (webui_commands.sh).
		webui_commands "${@:2}"
		;;
	adopt)
		webui_adopt_site "${2:-}" "${3:-}"
		;;
	clone)
		# Clone a site into a new one: clone <source> <name> (webui_clone.sh).
		webui_clone_site "${2:-}" "${3:-}"
		;;
	export)
		# Export a site into one file: export <domain> (webui_export.sh).
		webui_export_site "${2:-}"
		;;
	import)
		# Make a site from an export file: import <file> [name] (webui_export.sh).
		webui_import_site "${2:-}" "${3:-}"
		;;
	snapshot)
		# Site snapshots: snapshot list | create | restore | delete <domain> ... (webui_snapshots.sh).
		webui_snapshots "${@:2}"
		;;
	git)
		# The site's Git repository: git status | fetch | pull | push <domain> (webui_git.sh).
		webui_git "${2:-}" "${3:-}"
		;;
	share)
		# Share link: share start | stop | status <domain> (webui_share.sh).
		webui_share "${2:-}" "${3:-}"
		;;
	version)
		# Change an existing site's versions: info | set (webui_versions.sh).
		webui_versions "${@:2}"
		;;
	pro)
		# The PRO plugin's own commands: pro <command> ... (sh/core/pro.sh).
		pro_webui_dispatch "${@:2}"
		;;
	update)
		# docker-env itself: status | apply | migrate (sh/system/updates/env_update.sh).
		env_update_dispatch "${2:-}"
		;;
	updates)
		# Developer updates check (sh/system/updates). Writes data/updates.json.
		updates_check_refresh force
		;;
	*)
		echo '{"ok":false,"error":"unknown command"}' >&2
		return 1
		;;
	esac
}
