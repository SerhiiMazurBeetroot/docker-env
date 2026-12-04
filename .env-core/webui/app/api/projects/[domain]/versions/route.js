import { NextResponse } from "next/server";
import { readSiteVersions, streamVersionChange } from "../../../../../lib/cli";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// The site's current versions and what each can change to.
export async function GET(request, props) {
	const params = await props.params;
	const domain = decodeURIComponent(params.domain || "");
	const result = await readSiteVersions(domain, request.signal);
	return NextResponse.json(result.body, { status: result.status });
}

// Change them: body { changes: { PHP_VERSION: "8.4", ... } }. Streams the CLI output.
export async function POST(request, props) {
	const params = await props.params;
	const domain = decodeURIComponent(params.domain || "");
	let body = {};
	try {
		body = await request.json();
	} catch {
		body = {};
	}
	const info = await readSiteVersions(domain, request.signal);
	if (!info.body.ok) return NextResponse.json(info.body, { status: info.status });

	const result = streamVersionChange(domain, info.body.type, body.changes, request.signal);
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
