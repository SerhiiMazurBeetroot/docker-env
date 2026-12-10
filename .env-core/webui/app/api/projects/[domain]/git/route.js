import { NextResponse } from "next/server";
import { readGitStatus } from "../../../../../lib/cli";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// The site's Git repository: branch, upstream, ahead/behind, changes, last commit, remote.
export async function GET(request, props) {
	const params = await props.params;
	const domain = decodeURIComponent(params.domain || "");
	const result = await readGitStatus(domain);
	return NextResponse.json(result.body, { status: result.status });
}
