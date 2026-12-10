import { NextResponse } from "next/server";
import { recordOpen } from "../../../../lib/links";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// { id }: one more open of a link, or of a site ("site:<domain>"). Sent with
// navigator.sendBeacon as the page opens a new tab, so the body may be plain text.
export async function POST(request) {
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
