import { NextResponse } from "next/server";
import { createWpLogin } from "../../../../../lib/wpLogin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// A one-time link that signs the first administrator into wp-admin (60 s, single use).
export async function POST(request, props) {
	const params = await props.params;
	const domain = decodeURIComponent(params.domain || "");
	const result = await createWpLogin(domain);
	return NextResponse.json(result.body, { status: result.status, headers: { "Cache-Control": "no-store" } });
}
