import { NextResponse } from "next/server";
import { readSnapshots } from "../../../../../lib/cli";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// The site's snapshots, read from disk.
export async function GET(request, props) {
	const params = await props.params;
	const domain = decodeURIComponent(params.domain || "");
	const result = readSnapshots(domain);
	return NextResponse.json(result.body, { status: result.status });
}
