import { NextResponse } from "next/server";
import { recordDiagnostic } from "../../../lib/diagnostics";
import { envUpdateStatus, isApplyRunning, runEnvUpdateCheck, readEnvUpdate } from "../../../lib/envUpdate";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// The docker-env update status. Checked again when the saved one is older than a day.
export async function GET() {
	const data = await envUpdateStatus();
	return NextResponse.json({ ok: true, applying: isApplyRunning(), data });
}

// "Check now".
export async function POST() {
	const result = await runEnvUpdateCheck();
	const data = readEnvUpdate();
	if (result.code !== 0) {
		const log = `${result.stdout}\n${result.stderr}`.trim();
		recordDiagnostic({ source: "webui", action: "env-update", message: "docker-env update check failed", detail: log });
		return NextResponse.json({ ok: false, error: "Could not check for updates", data }, { status: 502 });
	}
	return NextResponse.json({ ok: true, applying: isApplyRunning(), data });
}
