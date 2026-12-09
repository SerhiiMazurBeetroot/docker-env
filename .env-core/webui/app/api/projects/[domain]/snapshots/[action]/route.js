import { NextResponse } from "next/server";
import { streamSnapshotAction } from "../../../../../../lib/cli";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// create { name } | restore { id, backup } | delete { id }. Streams the CLI output.
export async function POST(request, props) {
	const params = await props.params;
	const domain = decodeURIComponent(params.domain || "");
	let body = {};
	try {
		body = await request.json();
	} catch {
		body = {};
	}
	const result = streamSnapshotAction(domain, params.action || "", body, request.signal);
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
