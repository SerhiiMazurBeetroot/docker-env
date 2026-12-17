import { NextResponse } from "next/server";
import { readXdebugInfo, streamXdebugSet } from "../../../../../lib/cli";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Whether the site's PHP has Xdebug, whether it is on, and the IDE's path mappings.
export async function GET(request, props) {
	const params = await props.params;
	const domain = decodeURIComponent(params.domain || "");
	const result = await readXdebugInfo(domain);
	return NextResponse.json(result.body, { status: result.status });
}

// Turn it on or off: body { state: "on" | "off" }. Streams the CLI output.
export async function POST(request, props) {
	const params = await props.params;
	const domain = decodeURIComponent(params.domain || "");
	let body = {};
	try {
		body = await request.json();
	} catch {
		body = {};
	}
	const result = streamXdebugSet(domain, body?.state, request.signal);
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
