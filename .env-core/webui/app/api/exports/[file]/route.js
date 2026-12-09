import fs from "fs";
import { Readable } from "stream";
import { NextResponse } from "next/server";
import { exportPath } from "../../../../lib/exports.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function resolve(params) {
	const name = decodeURIComponent(params.file || "");
	const file = exportPath(name);
	if (!file || !fs.existsSync(/*turbopackIgnore: true*/ file))
		return { error: NextResponse.json({ ok: false, error: "Export not found" }, { status: 404 }) };
	return { name, file };
}

// Download an export.
export async function GET(_request, props) {
	const found = resolve(await props.params);
	if (found.error) return found.error;
	const stat = fs.statSync(/*turbopackIgnore: true*/ found.file);
	return new Response(Readable.toWeb(fs.createReadStream(/*turbopackIgnore: true*/ found.file)), {
		headers: {
			"Content-Type": "application/x-tar",
			"Content-Length": String(stat.size),
			"Content-Disposition": `attachment; filename="${found.name}"`,
			"Cache-Control": "no-store",
		},
	});
}

export async function DELETE(_request, props) {
	const found = resolve(await props.params);
	if (found.error) return found.error;
	fs.rmSync(/*turbopackIgnore: true*/ found.file, { force: true });
	return NextResponse.json({ ok: true, removed: found.name });
}
