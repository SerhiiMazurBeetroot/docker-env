import fs from "fs";
import { Readable } from "stream";
import { NextResponse } from "next/server";
import { dumpPath, isCompressedDump } from "../../../../../../../lib/cli/database.js";
import { readDatabaseInfo } from "../../../../../../../lib/cli";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function resolveDump(props, signal) {
	const params = await props.params;
	const domain = decodeURIComponent(params.domain || "");
	const name = decodeURIComponent(params.file || "");
	const info = await readDatabaseInfo(domain, signal);
	if (!info.body.ok) return { error: NextResponse.json(info.body, { status: info.status }) };
	const file = dumpPath(info.body.dir, name);
	if (!file || !fs.existsSync(file)) {
		return { error: NextResponse.json({ ok: false, error: "Dump not found" }, { status: 404 }) };
	}
	return { domain, name, file, busy: info.body.busy };
}

export async function GET(request, props) {
	const found = await resolveDump(props, request.signal);
	if (found.error) return found.error;
	const stat = fs.statSync(/*turbopackIgnore: true*/ found.file);
	return new Response(Readable.toWeb(fs.createReadStream(/*turbopackIgnore: true*/ found.file)), {
		headers: {
			"Content-Type": isCompressedDump(found.name) ? "application/gzip" : found.name.endsWith(".dump") ? "application/octet-stream" : "application/sql",
			"Content-Length": String(stat.size),
			"Content-Disposition": `attachment; filename="${found.name}"`,
			"Cache-Control": "no-store",
		},
	});
}

export async function DELETE(request, props) {
	const found = await resolveDump(props, request.signal);
	if (found.error) return found.error;
	if (found.busy) {
		return NextResponse.json({ ok: false, error: `An action is already running for ${found.domain}` }, { status: 409 });
	}
	fs.rmSync(found.file, { force: true });
	return NextResponse.json({ ok: true, removed: found.name });
}
