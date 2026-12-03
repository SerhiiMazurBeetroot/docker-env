import crypto from "crypto";
import fs from "fs";
import path from "path";
import { Readable, Transform } from "stream";
import { pipeline } from "stream/promises";
import { NextResponse } from "next/server";
import { authErrorResponse } from "../../../../../lib/auth.js";
import { freeDumpName, isCompressedDump, readDatabaseInfo, sanitizeDumpName } from "../../../../../lib/cli/database.js";
import { dumpFitsDatabase, dumpTypesFor } from "../../../../lib/dumps.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Upload a .sql or .sql.gz dump (or a .dump for PostgreSQL) into the site's dump folder. The body is the raw file.
// proxy.js skips /api/uploads/ because the proxy buffers request bodies and cuts
// them at 10 MB, so this route checks the sign-in token itself.
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024 * 1024;

export async function POST(request, props) {
	const denied = authErrorResponse(request);
	if (denied) return denied;

	const params = await props.params;
	const domain = decodeURIComponent(params.domain || "");
	const wanted = sanitizeDumpName(request.nextUrl.searchParams.get("name"));
	if (!wanted) {
		return NextResponse.json({ ok: false, error: "Choose a .sql, .sql.gz or .dump file" }, { status: 400 });
	}
	if (!request.body) {
		return NextResponse.json({ ok: false, error: "Empty upload" }, { status: 400 });
	}

	const info = await readDatabaseInfo(domain, request.signal);
	if (!info.body.ok) return NextResponse.json(info.body, { status: info.status });
	if (!info.body.dbType || !info.body.dir) {
		return NextResponse.json({ ok: false, error: `${domain} has no database` }, { status: 400 });
	}

	if (!dumpFitsDatabase(wanted, info.body.dbType)) {
		const { label } = dumpTypesFor(info.body.dbType);
		return NextResponse.json(
			{ ok: false, error: `A .dump file is for PostgreSQL. This site's database takes ${label} files.` },
			{ status: 400 },
		);
	}

	const dir = info.body.dir;
	fs.mkdirSync(dir, { recursive: true });
	const partial = path.join(dir, `.upload-${crypto.randomBytes(6).toString("hex")}.part`);
	let bytes = 0;
	const compressed = isCompressedDump(wanted);
	const limit = new Transform({
		transform(chunk, _enc, done) {
			// gzip files start with 1f 8b. Checked on the first bytes, so a renamed plain file fails now, not at restore.
			if (compressed && bytes === 0 && chunk.length >= 2 && (chunk[0] !== 0x1f || chunk[1] !== 0x8b)) {
				done(new Error("This .sql.gz file is not gzip-compressed"));
				return;
			}
			bytes += chunk.length;
			if (bytes > MAX_UPLOAD_BYTES) done(new Error("File is larger than 4 GB"));
			else done(null, chunk);
		},
	});

	try {
		await pipeline(Readable.fromWeb(request.body), limit, fs.createWriteStream(partial));
		if (!bytes) throw new Error("Empty upload");
		const name = freeDumpName(dir, wanted);
		fs.renameSync(partial, path.join(dir, name));
		return NextResponse.json({ ok: true, name, size: bytes });
	} catch (err) {
		fs.rmSync(partial, { force: true });
		return NextResponse.json({ ok: false, error: err.message || "Upload failed" }, { status: 400 });
	}
}
