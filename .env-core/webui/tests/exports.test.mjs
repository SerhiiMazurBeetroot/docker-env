import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { isExportName, parseExportName, suggestImportName } from "../app/lib/exports.js";
import { exportPath, isImportName, listExports, looksLikeTar, newImportName, sweepImports } from "../lib/exports.js";
import { streamExportSite, streamImportSite } from "../lib/cli/siteExport.js";

test("export file names", () => {
	assert.equal(isExportName("blog-2026-12-09-101500.docker-env.tar"), true);
	assert.equal(isExportName("my-shop-2026-12-09-101500-2.docker-env.tar"), true);
	assert.equal(isExportName("../blog-2026-12-09-101500.docker-env.tar"), false);
	assert.equal(isExportName("blog.docker-env.tar"), false);
	assert.equal(isExportName("blog-2026-12-09-101500.tar"), false);
	assert.deepEqual(parseExportName("my-shop-2026-12-09-101500.docker-env.tar"), { site: "my-shop", created: "2026-12-09T10:15:00" });
	assert.equal(parseExportName("nope"), null);
});

test("the import name suggested from a file name", () => {
	assert.equal(suggestImportName("blog-2026-12-09-101500.docker-env.tar"), "blog");
	assert.equal(suggestImportName("my-shop-2026-12-09-101500-3.docker-env.tar"), "my-shop");
	assert.equal(suggestImportName("blog-2026-12-09-101500.docker-env (1).tar"), "blog", "a second download keeps the name");
	assert.equal(suggestImportName("Client Site.tar"), "client-site");
	assert.equal(suggestImportName(""), "");
});

test("a site's exports, newest first, and only valid names", () => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "exports-"));
	const dir = path.join(root, "exports");
	fs.mkdirSync(dir);
	for (const name of [
		"blog-2026-12-08-090000.docker-env.tar",
		"blog-2026-12-09-101500.docker-env.tar",
		"blog-copy-2026-12-09-101500.docker-env.tar",
		".tmp-2026-12-09-110000.tar",
		"notes.txt",
	]) {
		fs.writeFileSync(path.join(dir, name), "x".repeat(10));
	}
	const list = listExports("blog", root);
	assert.deepEqual(
		list.map((item) => item.file),
		["blog-2026-12-09-101500.docker-env.tar", "blog-2026-12-08-090000.docker-env.tar"],
	);
	assert.equal(list[0].size, 10);
	assert.equal(listExports("other", root).length, 0);
	assert.equal(exportPath("../../etc/passwd", root), "");
	assert.equal(exportPath("blog-2026-12-09-101500.docker-env.tar", root), path.join(dir, "blog-2026-12-09-101500.docker-env.tar"));
});

test("uploads: random names, a tar check, and old ones swept", () => {
	const name = newImportName();
	assert.equal(isImportName(name), true);
	assert.notEqual(newImportName(), name);
	assert.equal(isImportName("../x.docker-env.tar"), false);

	const block = Buffer.alloc(512);
	block.write("ustar", 257, "latin1");
	assert.equal(looksLikeTar(block), true);
	assert.equal(looksLikeTar(Buffer.from("PK\u0003\u0004 a zip file".padEnd(300, " "))), false);
	assert.equal(looksLikeTar(Buffer.alloc(100)), false);

	const root = fs.mkdtempSync(path.join(os.tmpdir(), "imports-"));
	const dir = path.join(root, "imports");
	fs.mkdirSync(dir);
	const old = path.join(dir, newImportName());
	const fresh = path.join(dir, newImportName());
	const other = path.join(dir, "keep-me.txt");
	for (const file of [old, fresh, other]) fs.writeFileSync(file, "x");
	const day = 24 * 60 * 60 * 1000;
	fs.utimesSync(old, new Date(Date.now() - 2 * day), new Date(Date.now() - 2 * day));
	assert.equal(sweepImports(root), 1);
	assert.deepEqual(fs.readdirSync(dir).sort(), [path.basename(fresh), "keep-me.txt"].sort());
});

test("export and import refuse bad input before running anything", () => {
	assert.equal(streamExportSite("../x").error.status, 400);
	assert.equal(streamImportSite("../../etc/passwd", "blog").error.status, 400);
	assert.equal(streamImportSite("blog.docker-env.tar", "blog").error.status, 400, "only an upload's own name");
	assert.equal(streamImportSite(newImportName(), "blog").error.status, 404, "an upload that is not there");
});
