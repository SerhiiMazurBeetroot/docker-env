import fs from "fs";
import path from "path";
import { streamLockedCli } from "./stream.js";
import { isSafeDomain, locks } from "./shared.js";
import { EXPORT_TYPES } from "../../app/lib/exports.js";
import { cleanCloneName } from "../../app/lib/clone.js";
import { importsDir, isImportName, listExports } from "../exports.js";
import { siteDatabaseRunning, siteRow } from "../siteFiles.js";

// Export a site into one file, or make a new site from one (sh/system/webui/webui_export.sh).

export function readExports(domain) {
	if (!isSafeDomain(domain)) return { status: 400, body: { ok: false, error: "Invalid domain" } };
	const row = siteRow(domain);
	if (!row) return { status: 404, body: { ok: false, error: "Unknown project" } };
	return {
		status: 200,
		body: {
			ok: true,
			supported: EXPORT_TYPES.has(row.type),
			type: row.type || "",
			dbType: row.dbType || "",
			dbRunning: row.dbType ? siteDatabaseRunning(domain) : true,
			exports: listExports(domain),
			busy: locks.has(`domain:${domain}`) || locks.has("bulk"),
		},
	};
}

export function streamExportSite(domain, signal) {
	if (!isSafeDomain(domain)) return { error: { status: 400, body: { ok: false, error: "Invalid domain" } } };
	return streamLockedCli(["export", domain], `domain:${domain}`, signal, {
		domain,
		action: "export",
		target: domain,
		// A database dump and an archive of the site's files.
		timeoutMs: 30 * 60 * 1000,
	});
}

// file: an upload's name in data/imports. The upload is removed when the import ends,
// done or not: it can be uploaded again.
export function streamImportSite(file, newName, signal) {
	if (!isImportName(file)) return { error: { status: 400, body: { ok: false, error: "Upload the export file first" } } };
	const upload = path.join(importsDir(), file);
	if (!fs.existsSync(upload)) return { error: { status: 404, body: { ok: false, error: "The upload is gone. Choose the file again." } } };
	const name = cleanCloneName(newName);
	if (!name) return { error: { status: 400, body: { ok: false, error: "Use letters, digits and dashes for the name" } } };
	if (siteRow(name)) return { error: { status: 409, body: { ok: false, error: `A site named ${name} already exists` } } };
	return streamLockedCli(["import", file, name], `domain:${name}`, signal, {
		domain: name,
		action: "import",
		target: name,
		// A full create, then the files and the database: allow a slow machine.
		timeoutMs: 30 * 60 * 1000,
		onClose: () => fs.rmSync(upload, { force: true }),
	});
}
