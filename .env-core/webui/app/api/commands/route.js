import { NextResponse } from "next/server";
import { readSiteCommands } from "../../../lib/cli";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Every site's own commands (.docker-env.yml), for the command palette.
export async function GET() {
	const result = await readSiteCommands();
	return NextResponse.json(result.body, { status: result.status });
}
