import { NextResponse } from "next/server";
import { readDatabaseInfo } from "../../../../../lib/cli";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request, props) {
	const params = await props.params;
	const domain = decodeURIComponent(params.domain || "");
	const result = await readDatabaseInfo(domain, request.signal);
	return NextResponse.json(result.body, { status: result.status });
}
