#!/bin/bash

# The volumes Delete, Stop and Rebuild remove: only the site's own. Delete takes every unnamed
# one, Stop and Rebuild only those the image fills again.

# SC2329: the stubs are called by the code under test.
# shellcheck disable=SC2329

unit_source "project/docker/docker_helpers.sh"
unit_source "project/docker/docker_stop.sh"
unit_source "project/docker/docker_stop_all.sh"
unit_source "project/docker/docker_delete.sh"
unit_source "project/docker/docker_rebuild.sh"
unit_source "project/tools/services/services.sh"

dv_core=$(printf 'a%.0s' {1..64})
dv_data=$(printf 'b%.0s' {1..64})
dv_other=$(printf 'c%.0s' {1..64})

# Runs ACTION and prints the volumes it removed. The site's containers are DV_IDS; they
# mount core (twice), an unnamed data volume, the database's and a named one at core's path.
dv_run() (
	docker_require_project_context() { return 0; }
	database_snapshot_before_delete() { return 0; }
	database_auto_backup() { return 0; }
	docker_nginx_restart() { return 0; }
	container_is_running() { return 0; }
	fix_permissions() { return 0; }
	nextjs_local_remove() { return 0; }
	delete_site_data() { return 0; }
	notice_windows_host() { return 0; }
	reset_session_var() { return 0; }
	unset_variables() { return 0; }
	get_project_dir() { return 0; }
	instances_domain_names() { echo blog; }
	docker_compose_output() { [[ -z "$DV_IDS" ]] || printf '%s\n' "$DV_IDS"; }
	docker_compose_runner() {
		[[ "${DV_DOWN_FAILS:-0}" -eq 0 ]] || return 1
		DV_IDS=""
	}
	docker() {
		case "$1 $2" in
		"inspect -f")
			printf '%s\n' "$dv_core /var/www/html" "" "$dv_core /var/www/html" \
				"$dv_data /var/lib/postgresql" "blog_db_data /var/lib/mysql" "blog_core /var/www/html" ${DV_MORE:+"$DV_MORE"}
			;;
		"volume ls") printf '%s\n' "$dv_core" "$dv_data" "$dv_other" blog_db_data ;;
		"volume inspect") ! grep -qx "$3" "$UNIT_TMP/dv-removed" ;;
		"volume rm") printf '%s\n' "$3" >>"$UNIT_TMP/dv-removed" ;;
		esac
	}
	DOMAIN_NAME=blog DOCKER_CONTAINER_APP=blog-app DOCKER_VOLUME_DB="$DV_DB" PROJECT_ROOT_DIR=/x
	PROJECT_DOCKER_DIR="$UNIT_TMP/dv-docker"
	mkdir -p "$PROJECT_DOCKER_DIR"
	: >"$PROJECT_DOCKER_DIR/docker-compose.yml"
	: >"$UNIT_TMP/dv-removed"
	"$1" >"$UNIT_TMP/dv-out" 2>&1
	cat "$UNIT_TMP/dv-removed"
)
DV_IDS=$'c1\nc2'
DV_DB=blog_db_data
dv_extra=$'blog_meilisearch_data\nblog_minio_data'
assert_eq "$dv_core" "$(dv_run docker_stop)" "Stop removes the core volume, and keeps the data volume"
assert_eq "$dv_core" "$(dv_run docker_stop_all)" "Stop all does the same"
assert_eq "" "$(DV_DOWN_FAILS=1 dv_run docker_stop)" "Stop removes nothing when down fails"
assert_eq "" "$(DV_IDS="" dv_run docker_stop)" "Stop of a stopped site removes nothing"
assert_eq "$(printf '%s\n' "$dv_core" blog_db_data "$dv_data" "$dv_extra")" "$(dv_run docker_delete_project)" "Delete removes the database's, every unnamed one and the extra services', once"
assert_false "and warns about none" grep -q "Could not delete" "$UNIT_TMP/dv-out"
assert_eq "$(printf '%s\n' "$dv_core" "$dv_data" "$dv_extra")" "$(DV_DB="" dv_run docker_delete_project)" "Delete of a site without a database volume"
assert_eq "$(printf '%s\n' blog_db_data "$dv_extra")" "$(DV_IDS="" dv_run docker_delete_project)" "Delete without containers: only the named volumes"

# Also a Next.js site's packages and build, never another unnamed volume.
dv_modules=$(printf 'd%.0s' {1..64})
dv_next=$(printf 'e%.0s' {1..64})
dv_more="$dv_modules /app/node_modules"$'\n'"$dv_next /app/.next"
assert_eq "$(printf '%s\n' "$dv_core" "$dv_modules" "$dv_next")" "$(DV_MORE="$dv_more" dv_run docker_rebuild)" "Rebuild removes what the image fills again, and keeps the data volume"
for dv_action in docker_stop docker_stop_all; do
	assert_eq "$(printf '%s\n' "$dv_core" "$dv_modules" "$dv_next")" "$(DV_MORE="$dv_more" dv_run "$dv_action")" "${dv_action} does the same"
done
assert_eq "" "$(DV_DOWN_FAILS=1 dv_run docker_rebuild)" "Rebuild removes nothing when it fails"
assert_eq "" "$(DV_IDS="" dv_run docker_rebuild)" "Rebuild of a stopped site removes nothing"

unset -f dv_run
unset dv_core dv_data dv_other dv_extra dv_modules dv_next dv_more dv_action DV_IDS DV_DB
