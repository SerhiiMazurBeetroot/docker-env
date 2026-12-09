// Site exports on disk (site page → Export) and uploaded export files waiting to be
// imported (New site → Import). The shell makes and reads them
// (sh/system/webui/webui_export.sh):
//   data/exports/<domain>-<time>.docker-env.tar   finished exports, listed per site
//   data/imports/<name>.docker-env.tar           uploads, removed after an import
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { isExportName, parseExportName } from "../app/lib/exports.js";
import { instancesDir } from "./cli/shared.js";

export function exportsDir(root = instancesDir()) {
	return path.join(root, "exports");
}

export function importsDir(root = instancesDir()) {
	return path.join(root, "imports");
}

// A site's finished exports, newest first.
export function listExports(domain, root = instancesDir()) {
	let entries = [];
	try {
		entries = fs.readdirSync(exportsDir(root), { withFileTypes: true });
	} catch {
		return [];
	}
	return entries
		.filter((entry) => entry.isFile() && isExportName(entry.name) && parseExportName(entry.name).site === domain)
		.map((entry) => {
			const stat = fs.statSync(path.join(exportsDir(root), entry.name));
			return { file: entry.name, size: stat.size, created: parseExportName(entry.name).created };
		})
		.sort((a, b) => b.file.localeCompare(a.file));
}

// The path of an export by its file name, or "" when the name is not an export's.
export function exportPath(name, root = instancesDir()) {
	if (!isExportName(name)) return "";
	return path.join(exportsDir(root), name);
}

// A name for an uploaded file in the imports folder: random, so two uploads never meet.
export function newImportName() {
	return `upload-${crypto.randomBytes(8).toString("hex")}.docker-env.tar`;
}

const IMPORT_NAME_RE = /^upload-[0-9a-f]{16}\.docker-env\.tar$/;

export function isImportName(name) {
	return IMPORT_NAME_RE.test(String(name ?? ""));
}

// A tar file has "ustar" at byte 257 of its first block.
export function looksLikeTar(firstBytes) {
	return firstBytes.length >= 262 && firstBytes.subarray(257, 262).toString("latin1") === "ustar";
}

// Uploads never imported (the dialog was closed, the page went away): removed after a
// day, when the next upload starts. Unfinished uploads (.part) go the same way.
export function sweepImports(root = instancesDir(), now = Date.now(), maxAgeMs = 24 * 60 * 60 * 1000) {
	const dir = importsDir(root);
	let entries = [];
	try {
		entries = fs.readdirSync(dir, { withFileTypes: true });
	} catch {
		return 0;
	}
	let removed = 0;
	for (const entry of entries) {
		if (!entry.isFile() || !/^\.?upload-[0-9a-f]{16}\.docker-env\.tar(\.part)?$/.test(entry.name)) continue;
		const file = path.join(dir, entry.name);
		try {
			if (now - fs.statSync(file).mtimeMs > maxAgeMs) {
				fs.rmSync(file, { force: true });
				removed += 1;
			}
		} catch {
			// gone already
		}
	}
	return removed;
}
