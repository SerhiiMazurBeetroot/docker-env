import { NextResponse } from "next/server";
import { bookmarkStatuses, readBookmarksState } from "../../../../lib/bookmarks";
import { runningContainerRows } from "../../../../lib/listSnapshot";
import { wipFeatureDenied } from "../../../../lib/features";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// { status: { "<id>": "up" | "down" | "unknown" } } for bookmarks on this machine.
export async function GET() {
	const denied = wipFeatureDenied("bookmarks");
	if (denied) return Response.json(denied.body, { status: denied.status });
	const { bookmarks } = readBookmarksState();
	const rows = (await runningContainerRows()) || [];
	return NextResponse.json({ ok: true, status: await bookmarkStatuses(bookmarks, rows) });
}
