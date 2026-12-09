import { NextResponse } from "next/server";
import { streamImportSite } from "../../../lib/cli";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Make a site from an uploaded export file: body { file, name }. Streams the CLI output.
export async function POST(request) {
	let body = {};
	try {
		body = await request.json();
	} catch {
		body = {};
	}
	const result = streamImportSite(String(body.file || ""), body.name, request.signal);
	if (result.error) return NextResponse.json(result.error.body, { status: result.error.status });

	return new Response(result.stream, {
		headers: {
			"Content-Type": "text/event-stream; charset=utf-8",
			"Cache-Control": "no-cache, no-transform",
			Connection: "keep-alive",
			"X-Accel-Buffering": "no",
		},
	});
}
