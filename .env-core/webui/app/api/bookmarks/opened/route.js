import { NextResponse } from "next/server";
import { recordOpen } from "../../../../lib/bookmarks";
import { wipFeatureDenied } from "../../../../lib/features";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// { id }: one more open of a bookmark, or of a site ("site:<domain>"). Sent with
// navigator.sendBeacon as the page opens a new tab, so the body may be plain text.
export async function POST(request) {
	const denied = wipFeatureDenied("bookmarks");
	if (denied) return Response.json(denied.body, { status: denied.status });
	let body;
	try {
		body = JSON.parse(await request.text());
	} catch {
		return NextResponse.json({ ok: false, error: "Invalid request" }, { status: 400 });
	}
	try {
		const result = recordOpen(body?.id);
		return NextResponse.json(result.body, { status: result.status });
	} catch {
		return NextResponse.json({ ok: false, error: "Could not count the open" }, { status: 500 });
	}
}
