import { NextResponse } from "next/server";
import { setShareEnabled, shareEnabled } from "../../../../lib/share";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET() {
	return NextResponse.json({ ok: true, enabled: shareEnabled() });
}

export async function PUT(request) {
	let body;
	try {
		body = await request.json();
	} catch {
		return NextResponse.json({ ok: false, error: "Invalid request" }, { status: 400 });
	}
	if (typeof body?.enabled !== "boolean") {
		return NextResponse.json({ ok: false, error: "enabled must be true or false" }, { status: 400 });
	}
	try {
		return NextResponse.json({ ok: true, ...setShareEnabled(body.enabled) });
	} catch {
		return NextResponse.json({ ok: false, error: "Could not save the setting" }, { status: 500 });
	}
}
