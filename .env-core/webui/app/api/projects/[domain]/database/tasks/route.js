import { NextResponse } from "next/server";
import { listDatabaseTasks } from "../../../../../../lib/cli";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Running and recently finished database tasks of a site, so a reloaded page can pick
// its task up again (still running: output so far; finished: the result).
export async function GET(request, props) {
	const params = await props.params;
	const domain = decodeURIComponent(params.domain || "");
	const result = listDatabaseTasks(domain);
	return NextResponse.json(result.body, { status: result.status, headers: { "Cache-Control": "no-store" } });
}
