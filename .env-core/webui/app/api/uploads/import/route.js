import fs from "fs";
import path from "path";
import { Readable, Transform } from "stream";
import { pipeline } from "stream/promises";
import { NextResponse } from "next/server";
import { authErrorResponse } from "../../../../lib/auth.js";
import { importsDir, looksLikeTar, newImportName, sweepImports } from "../../../../lib/exports.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Upload an export file (.docker-env.tar) for New site → Import. The body is the raw file.
// proxy.js skips /api/uploads/ (it buffers bodies and cuts them at 10 MB), so this route
// checks the sign-in token itself. The file gets a random name; POST /api/imports uses it.
const MAX_UPLOAD_BYTES = 20 * 1024 * 1024 * 1024;

export async function POST(request) {
	const denied = authErrorResponse(request);
	if (denied) return denied;
	if (!request.body) return NextResponse.json({ ok: false, error: "Empty upload" }, { status: 400 });

	const dir = importsDir();
	fs.mkdirSync(dir, { recursive: true });
	sweepImports();
	const name = newImportName();
	const partial = path.join(dir, `.${name}.part`);
	let bytes = 0;
	let head = Buffer.alloc(0);
	const check = new Transform({
		transform(chunk, _enc, done) {
			// A tar has "ustar" in its first block: checked early, so a wrong file fails now.
			if (head.length < 512) {
				head = Buffer.concat([head, chunk]).subarray(0, 512);
				if (head.length >= 262 && !looksLikeTar(head)) {
					done(new Error("This is not a docker-env export file (.docker-env.tar)"));
					return;
				}
			}
			bytes += chunk.length;
			if (bytes > MAX_UPLOAD_BYTES) done(new Error("File is larger than 20 GB"));
			else done(null, chunk);
		},
	});

	try {
		await pipeline(Readable.fromWeb(request.body), check, fs.createWriteStream(partial));
		if (!bytes || !looksLikeTar(head)) throw new Error("This is not a docker-env export file (.docker-env.tar)");
		fs.renameSync(partial, path.join(dir, name));
		return NextResponse.json({ ok: true, file: name, size: bytes });
	} catch (err) {
		fs.rmSync(partial, { force: true });
		return NextResponse.json({ ok: false, error: err.message || "Upload failed" }, { status: 400 });
	}
}
