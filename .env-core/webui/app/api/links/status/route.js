import { NextResponse } from "next/server";
import { linkStatuses, readLinksState } from "../../../../lib/links";
import { runningContainerRows } from "../../../../lib/listSnapshot";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// { status: { "<id>": "up" | "down" | "unknown" } } for links on this machine.
export async function GET() {
	const { links } = readLinksState();
	const rows = (await runningContainerRows()) || [];
	return NextResponse.json({ ok: true, status: await linkStatuses(links, rows) });
}
