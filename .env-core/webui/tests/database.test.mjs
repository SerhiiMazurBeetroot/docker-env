import assert from "node:assert/strict";
import { dumpFitsDatabase, dumpTypesFor } from "../app/lib/dumps.js";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { authErrorResponse } from "../lib/auth.js";
import {
	dumpDirInside,
	dumpExtension,
	dumpPath,
	freeDumpName,
	isCompressedDump,
	isSafeDumpName,
	isSafeTerm,
	listDumps,
	sanitizeDumpName,
	streamDatabaseAction,
} from "../lib/cli/database.js";
import { makeEnvDir, withEnv } from "./helpers.mjs";

test("isSafeDumpName accepts plain .sql, .sql.gz and .dump names only", () => {
	assert.equal(isSafeDumpName("blog.sql.gz"), true);
	assert.equal(isCompressedDump("blog.sql.gz"), true);
	assert.equal(isCompressedDump("blog.sql"), false);
	assert.equal(dumpExtension("Prod.SQL.GZ"), ".sql.gz");
	assert.equal(dumpExtension("prod.zip"), "");
	assert.equal(isSafeDumpName("dump-blog-2026-12-01-101500.sql"), true);
	assert.equal(isSafeDumpName("prod.blog_v2.sql"), true);
	assert.equal(isSafeDumpName("stage-wf_dev-2026-01-14.dump"), true);
	assert.equal(dumpExtension("Prod.DUMP"), ".dump");
	for (const bad of ["", "blog", "blog.gz", "blog.dump.gz", "blog.sql.dump.gz", "blog.sql.gz.gz", "blog.tar.gz", "blog.SQL", "../blog.sql.gz", "a/b.sql", ".hidden.sql", "a..b.sql", "my dump.sql"]) {
		assert.equal(isSafeDumpName(bad), false, bad);
	}
});

test("sanitizeDumpName turns a browser file name into a safe one", () => {
	assert.equal(sanitizeDumpName("blog.sql"), "blog.sql");
	assert.equal(sanitizeDumpName("C:\\Users\\me\\Prod Dump (1).SQL"), "Prod-Dump-1-.sql");
	assert.equal(sanitizeDumpName("../../etc/passwd.sql"), "passwd.sql");
	assert.equal(sanitizeDumpName("...hidden.sql"), "hidden.sql");
	assert.equal(sanitizeDumpName("dump.sql.gz"), "dump.sql.gz");
	assert.equal(sanitizeDumpName("Prod Dump (2).SQL.GZ"), "Prod-Dump-2-.sql.gz");
	assert.equal(sanitizeDumpName("backup.tar.gz"), "");
	assert.equal(sanitizeDumpName("backup.gz"), "");
	assert.equal(sanitizeDumpName(".sql"), "");
	assert.equal(sanitizeDumpName(null), "");
});

test("isSafeTerm allows one line up to 500 characters", () => {
	assert.equal(isSafeTerm("https://example.com"), true);
	assert.equal(isSafeTerm(`it's "quoted" $(not run)`), true);
	assert.equal(isSafeTerm(""), false);
	assert.equal(isSafeTerm("", { allowEmpty: true }), true);
	assert.equal(isSafeTerm("a\nb"), false);
	assert.equal(isSafeTerm("x".repeat(501)), false);
});

test("dumpDirInside keeps the dump folder inside ENV_DIR", () => {
	assert.equal(dumpDirInside("/env/wordpress/dev.blog.local/wp-database", "/env"), "/env/wordpress/dev.blog.local/wp-database");
	assert.equal(dumpDirInside("/env/../etc", "/env"), "");
	assert.equal(dumpDirInside("/elsewhere/db", "/env"), "");
	assert.equal(dumpDirInside("relative/db", "/env"), "");
	assert.equal(dumpDirInside("/env", "/env"), "");
});

test("dumpPath only resolves safe names directly in the folder", () => {
	assert.equal(dumpPath("/env/site/database", "blog.sql"), "/env/site/database/blog.sql");
	assert.equal(dumpPath("/env/site/database", "../blog.sql"), "");
	assert.equal(dumpPath("", "blog.sql"), "");
});

test("listDumps lists .sql files newest first and skips everything else", (t) => {
	const dir = path.join(makeEnvDir(t), "site", "database");
	fs.mkdirSync(path.join(dir, "temp"), { recursive: true });
	for (const [name, when] of [
		["old.sql", "2026-01-01T00:00:00Z"],
		["new.sql", "2026-06-01T00:00:00Z"],
		["notes.txt", "2026-06-01T00:00:00Z"],
		["zipped.sql.gz", "2026-03-01T00:00:00Z"],
		[".upload-abc.part", "2026-06-01T00:00:00Z"],
	]) {
		fs.writeFileSync(path.join(dir, name), "x");
		fs.utimesSync(path.join(dir, name), new Date(when), new Date(when));
	}
	assert.deepEqual(
		listDumps(dir).map((file) => [file.name, file.size]),
		[
			["new.sql", 1],
			["zipped.sql.gz", 1],
			["old.sql", 1],
		],
	);
	assert.deepEqual(listDumps(path.join(dir, "missing")), []);
});

test("a .dump is listed and accepted for PostgreSQL only", (t) => {
	const dir = path.join(makeEnvDir(t), "site", "database");
	fs.mkdirSync(dir, { recursive: true });
	fs.writeFileSync(path.join(dir, "stage.dump"), "PGDMP");
	fs.writeFileSync(path.join(dir, "plain.sql"), "x");
	assert.deepEqual(listDumps(dir, "POSTGRES").map((file) => file.name).sort(), ["plain.sql", "stage.dump"]);
	assert.deepEqual(listDumps(dir, "MYSQL").map((file) => file.name), ["plain.sql"]);
	assert.equal(dumpFitsDatabase("stage.dump", "POSTGRES"), true);
	assert.equal(dumpFitsDatabase("stage.dump", "MYSQL"), false);
	assert.equal(dumpFitsDatabase("blog.sql.gz", "MYSQL"), true);
	assert.equal(dumpFitsDatabase("notes.txt", "POSTGRES"), false);
	assert.equal(dumpTypesFor("POSTGRES").label, ".sql, .sql.gz or .dump");
	assert.equal(dumpTypesFor("MYSQL").accept, ".sql,.gz");
	assert.equal(sanitizeDumpName("wf stage (prod).dump"), "wf-stage-prod-.dump");
});

test("freeDumpName never overwrites an existing dump", (t) => {
	const dir = makeEnvDir(t);
	assert.equal(freeDumpName(dir, "blog.sql"), "blog.sql");
	fs.writeFileSync(path.join(dir, "blog.sql"), "x");
	fs.writeFileSync(path.join(dir, "blog-1.sql"), "x");
	assert.equal(freeDumpName(dir, "blog.sql"), "blog-2.sql");
	fs.writeFileSync(path.join(dir, "prod.sql.gz"), "x");
	assert.equal(freeDumpName(dir, "prod.sql.gz"), "prod-1.sql.gz", "the suffix goes before .sql.gz");
});

test("streamDatabaseAction refuses bad input before running the CLI", () => {
	assert.equal(streamDatabaseAction("blog", "drop", {}).error.status, 404);
	assert.equal(streamDatabaseAction("../blog", "backup", {}).error.status, 400);
	assert.equal(streamDatabaseAction("blog", "import", { file: "../x.sql" }).error.status, 400);
	assert.equal(streamDatabaseAction("blog", "import", { file: "x.tar.gz" }).error.status, 400);
	assert.equal(streamDatabaseAction("blog", "import", {}).error.status, 400);
	assert.equal(streamDatabaseAction("blog", "replace", { search: "" }).error.status, 400);
	assert.equal(streamDatabaseAction("blog", "replace", { search: "a\nb", replace: "c" }).error.status, 400);
});

test("authErrorResponse lets the upload route check the token like the proxy", (t) => {
	withEnv(t, { ENV_DIR: makeEnvDir(t), WEBUI_TOKEN: null });
	const url = "http://localhost/api/uploads/database/blog?name=a.sql";
	assert.equal(authErrorResponse(new Request(url)).status, 503);

	withEnv(t, { WEBUI_TOKEN: "secret" });
	assert.equal(authErrorResponse(new Request(url)).status, 401);
	assert.equal(authErrorResponse(new Request(url, { headers: { authorization: "Bearer nope" } })).status, 401);
	assert.equal(authErrorResponse(new Request(url, { headers: { authorization: "Bearer secret" } })), null);
});
