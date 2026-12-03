import { NextResponse } from "next/server";
import { recordDiagnostic } from "../../../../lib/diagnostics";
import { readEnvUpdate, runEnvUpdateApply } from "../../../../lib/envUpdate";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Update docker-env: fast-forward master, migrate, then restart the Web UI.
export async function POST() {
	const result = await runEnvUpdateApply();
	if (!result.ok) {
		if (!result.busy) {
			recordDiagnostic({ source: "webui", action: "env-update", message: "docker-env update failed", detail: result.log || result.error });
		}
		return NextResponse.json({ ...result, data: readEnvUpdate() }, { status: result.busy ? 409 : 400 });
	}
	return NextResponse.json({ ...result, data: readEnvUpdate() });
}
