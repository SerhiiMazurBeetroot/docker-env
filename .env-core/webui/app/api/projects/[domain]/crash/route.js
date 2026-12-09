import { NextResponse } from "next/server";
import { dismissCrash } from "../../../../../lib/crashes";
import { isSafeDomain } from "../../../../../lib/cli/shared";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Dismiss a site's crash alert.
export async function DELETE(_request, props) {
	const params = await props.params;
	const domain = decodeURIComponent(params.domain || "");
	if (!isSafeDomain(domain)) return NextResponse.json({ ok: false, error: "Invalid domain" }, { status: 400 });
	try {
		return NextResponse.json({ ok: true, dismissed: dismissCrash(domain) });
	} catch {
		return NextResponse.json({ ok: false, error: "Could not dismiss the alert" }, { status: 500 });
	}
}
