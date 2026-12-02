import { NextResponse } from "next/server";
import { streamDatabaseAction } from "../../../../../../lib/cli";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request, props) {
	const params = await props.params;
	const domain = decodeURIComponent(params.domain || "");
	const action = params.action || "";
	let body = {};
	try {
		body = await request.json();
	} catch {
		body = {};
	}
	const result = streamDatabaseAction(domain, action, body, request.signal);

	if (result.error) {
		return NextResponse.json(result.error.body, { status: result.error.status });
	}

	return new Response(result.stream, {
		headers: {
			"Content-Type": "text/event-stream; charset=utf-8",
			"Cache-Control": "no-cache, no-transform",
			Connection: "keep-alive",
			"X-Accel-Buffering": "no",
		},
	});
}
