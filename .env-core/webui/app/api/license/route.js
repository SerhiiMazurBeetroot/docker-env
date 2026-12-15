import { NextResponse } from "next/server";
import proServer from "@pro/server";
import { readLicense, removeLicense, saveLicense } from "../../../lib/license";
import { proState } from "../../../lib/pro";
import { wipFeatureDenied } from "../../../lib/features";

// PRO is developer-only for now ("pro" in sh/core/wip_features.ids, ENV_MODE=development).
function denied() {
	const result = wipFeatureDenied("pro");
	return result ? NextResponse.json(result.body, { status: result.status }) : null;
}

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// The PRO license (never its signature) and whether the PRO plugin is installed.
export function GET() {
	const refused = denied();
	if (refused) return refused;
	return NextResponse.json(proState(proServer));
}

// { text }: the license file's contents; saved when it is a good, current license.
export async function PUT(request) {
	const refused = denied();
	if (refused) return refused;
	let body;
	try {
		body = await request.json();
	} catch {
		return NextResponse.json({ ok: false, error: "Invalid request" }, { status: 400 });
	}
	const result = saveLicense(body?.text);
	if (!result.body.ok) return NextResponse.json(result.body, { status: result.status });
	return NextResponse.json(proState(proServer, readLicense()));
}

export function DELETE() {
	const refused = denied();
	if (refused) return refused;
	removeLicense();
	return NextResponse.json(proState(proServer));
}
