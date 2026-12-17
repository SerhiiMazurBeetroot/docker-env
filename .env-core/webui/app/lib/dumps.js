// Which dump files a site's database takes. Browser-safe; lib/cli/database.js uses it too.
//   .sql      plain SQL (MySQL and PostgreSQL)
//   .sql.gz   the same, gzip-compressed
//   .dump     pg_dump custom or tar format (pg_dump -Fc / -Ft), PostgreSQL only

const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,200}\.(sql(\.gz)?|dump)$/;

// ".sql.gz", ".sql", ".dump" (any case), or "" for anything else.
export function dumpExtension(name) {
	const match = String(name || "").match(/\.(sql(\.gz)?|dump)$/i);
	return match ? match[0].toLowerCase() : "";
}

// A plain dump file name: no path parts, a known extension.
export function isSafeDumpName(name) {
	return NAME.test(name || "") && !String(name).includes("..");
}

export function dumpTypesFor(dbType) {
	const postgres = dbType === "POSTGRES";
	return {
		extensions: postgres ? [".sql", ".sql.gz", ".dump"] : [".sql", ".sql.gz"],
		accept: postgres ? ".sql,.gz,.dump" : ".sql,.gz",
		label: postgres ? ".sql, .sql.gz or .dump" : ".sql or .sql.gz",
	};
}

// True when a file with this name can be restored into this kind of database.
export function dumpFitsDatabase(name, dbType) {
	const ext = dumpExtension(name);
	return Boolean(ext) && dumpTypesFor(dbType).extensions.includes(ext);
}

// A backup the schedule made (sh: DATABASE_SCHEDULED_GLOB): dump-<db>-<YYYY-MM-DD-HHMMSS>-scheduled.sql.
const SCHEDULED = /^dump-.+-\d{4}-\d{2}-\d{2}-\d{6}-scheduled\.sql$/;

export function isScheduledDumpName(name) {
	return SCHEDULED.test(String(name || ""));
}
