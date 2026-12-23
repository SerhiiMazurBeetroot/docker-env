import { NextResponse } from "next/server";
import { readSiteLimits, streamLimitsSet } from "../../../../../lib/cli";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// The site's CPU and memory limits, and what can be picked on this computer.
export async function GET(request, props) {
	const params = await props.params;
	const domain = decodeURIComponent(params.domain || "");
	const result = await readSiteLimits(domain);
	return NextResponse.json(result.body, { status: result.status });
}

// Change them: body { cpus: "2" | "none", memory: "2g" | "none" }; one left out stays as it
// is. Streams the CLI output.
export async function POST(request, props) {
	const params = await props.params;
	const domain = decodeURIComponent(params.domain || "");
	let body = {};
	try {
		body = await request.json();
	} catch {
		body = {};
	}
	const result = streamLimitsSet(domain, body, request.signal);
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
