import { NextResponse } from "next/server";
import { readExports } from "../../../../../lib/cli";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// The site's finished exports, newest first.
export async function GET(_request, props) {
	const params = await props.params;
	const result = readExports(decodeURIComponent(params.domain || ""));
	return NextResponse.json(result.body, { status: result.status });
}
