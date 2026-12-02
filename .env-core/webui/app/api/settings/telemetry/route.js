import { NextResponse } from "next/server";
import { setTelemetryEnabled, telemetryView } from "../../../../lib/telemetry";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET() {
	return NextResponse.json({ ok: true, ...telemetryView() });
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
		return NextResponse.json({ ok: true, ...setTelemetryEnabled(body.enabled) });
	} catch {
		return NextResponse.json({ ok: false, error: "Could not save the setting" }, { status: 500 });
	}
}
