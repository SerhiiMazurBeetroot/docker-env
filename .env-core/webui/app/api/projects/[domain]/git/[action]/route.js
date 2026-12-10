import { NextResponse } from "next/server";
import { streamGitAction } from "../../../../../../lib/cli";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// fetch | pull | push. Streams the CLI output.
export async function POST(request, props) {
	const params = await props.params;
	const domain = decodeURIComponent(params.domain || "");
	const result = streamGitAction(domain, params.action || "", request.signal);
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
