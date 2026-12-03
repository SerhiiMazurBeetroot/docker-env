"use client";

import { useEffect, useRef, useState } from "react";
import { commitKind, commitSummary, commitText, daysAgo, summaryText } from "../../lib/envUpdate";
import { useEnvUpdate } from "../updates/useEnvUpdate";

const SHOWN_COMMITS = 20;
// A rebuild runs npm install and next build first: allow for a slow machine.
const RECONNECT_TIMEOUT_MS = 15 * 60 * 1000;

const KIND = {
	feature: { label: "New", className: "border-accent/40 text-accent" },
	fix: { label: "Fix", className: "border-ok/40 text-ok" },
	change: { label: "Change", className: "border-line text-muted" },
};

/*
 * Settings → Updates: this copy's version, what master has that it does not, and the
 * Update button. The update fast-forwards master, runs the migrations, then restarts
 * the Web UI; the page waits for it to come back and reloads.
 */
export default function EnvUpdateCard() {
	const { data, loading, loaded, error, applying: applyingOnServer, check, setData } = useEnvUpdate();
	const [phase, setPhase] = useState("idle"); // idle | applying | restarting | failed | timeout
	const [result, setResult] = useState(null);
	const restarting = useRef(false);

	useEffect(() => () => {
		restarting.current = false;
	}, []);

	async function apply() {
		setPhase("applying");
		setResult(null);
		try {
			const response = await fetch("/api/env-update/apply", { method: "POST" });
			const body = await response.json().catch(() => ({}));
			if (body?.data) setData(body.data);
			setResult(body);
			if (!response.ok || !body?.ok) {
				setPhase("failed");
				return;
			}
			setPhase("restarting");
			await waitForRestart(body.restart, restarting);
		} catch {
			// The Web UI went away mid-request: the update restarts it.
			setPhase("restarting");
			await waitForRestart("rebuild", restarting);
		}
		if (restarting.current === "timeout") setPhase("timeout");
	}

	const busy = phase === "applying" || phase === "restarting" || applyingOnServer;
	const commits = data?.commits || [];
	const summary = summaryText(commitSummary(commits));
	const behind = Number(data?.behind) || 0;
	const release = data?.release?.tag ? data.release : null;

	let headline = loaded && !loading ? "No update information yet. Use Check now." : "Checking…";
	if (data) {
		if (data.error) headline = data.error;
		else if (behind > 0) headline = `Update available: ${data.latest && data.latest !== data.current ? `v${data.latest}` : `${behind} new change${behind === 1 ? "" : "s"}`}`;
		else headline = "docker-env is up to date.";
	}

	return (
		<section className="overflow-hidden rounded-2xl border border-line bg-panel/90">
			<div className="border-b border-line px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-muted">
				docker-env
			</div>

			<div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-4 py-4">
				<div className="min-w-0 flex-1">
					<p className="m-0 flex items-center gap-2 text-sm font-semibold text-fg">
						<span className="rounded-md bg-fg/[0.07] px-1.5 py-0.5 font-mono text-[12px]">{data?.current ? `v${data.current}` : "…"}</span>
						{headline}
					</p>
					<p className="m-0 mt-1.5 text-xs text-muted">
						{behind > 0 && summary ? `${summary} on ${data.upstreamBranch || "master"}. ` : ""}
						{data?.checkedAt ? `Checked ${daysAgo(data.checkedAt)}.` : ""}
						{error ? <span className="text-danger"> {error}</span> : null}
					</p>
				</div>
				<div className="flex shrink-0 items-center gap-2">
					<button
						type="button"
						onClick={check}
						disabled={loading || busy}
						className="h-8 rounded-lg border border-line px-3 text-[13px] font-medium text-fg hover:bg-fg/5 disabled:opacity-50"
					>
						{loading ? "Checking…" : "Check now"}
					</button>
					{behind > 0 ? (
						<button
							type="button"
							onClick={apply}
							disabled={!data?.canUpdate || busy || loading}
							className="h-8 rounded-lg bg-accent px-3 text-[13px] font-semibold text-ink hover:brightness-110 disabled:opacity-50"
						>
							{phase === "applying" || applyingOnServer ? "Updating…" : "Update"}
						</button>
					) : null}
				</div>
			</div>

			{behind > 0 && data && !data.canUpdate && data.reason ? (
				<p className="m-0 border-b border-line bg-warn/10 px-4 py-3 text-xs leading-5 text-fg/90">
					<span className="font-semibold">Can not update from here.</span> {data.reason} Update in the terminal instead:
					Settings → ENV_UPDATES, or <code className="font-mono">git pull</code> in the docker-env folder.
				</p>
			) : null}

			<Progress phase={phase} result={result} />

			{release ? (
				<div className="border-b border-line px-4 py-3.5">
					<p className="m-0 flex items-center gap-2 text-sm font-semibold text-fg">
						Latest release <span className="font-mono">v{release.tag}</span>
						<span className="text-xs font-normal text-muted">{daysAgo(release.date)}</span>
					</p>
					{release.summary ? <p className="m-0 mt-1 text-xs leading-5 text-muted">{release.summary}</p> : null}
					<a href={release.url} target="_blank" rel="noreferrer" className="mt-1.5 inline-block text-xs text-accent underline underline-offset-2">
						Release notes
					</a>
				</div>
			) : null}

			{commits.length ? (
				<div className="px-4 py-3.5">
					<p className="m-0 mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted">New on {data.upstreamBranch || "master"}</p>
					<ul className="m-0 list-none space-y-1.5 p-0">
						{commits.slice(0, SHOWN_COMMITS).map((commit) => {
							const kind = KIND[commitKind(commit.subject)];
							return (
								<li key={commit.hash} className="flex items-baseline gap-2 text-[13px]">
									<span className={`w-14 shrink-0 rounded border px-1 text-center font-mono text-[10px] uppercase ${kind.className}`}>
										{kind.label}
									</span>
									<span className="min-w-0 flex-1 text-fg/90">{commitText(commit.subject)}</span>
									<span className="shrink-0 font-mono text-[11px] text-muted">{commit.hash}</span>
								</li>
							);
						})}
					</ul>
					{commits.length > SHOWN_COMMITS ? (
						<p className="m-0 mt-2 text-xs text-muted">and {commits.length - SHOWN_COMMITS} more</p>
					) : null}
				</div>
			) : null}
		</section>
	);
}

function Progress({ phase, result }) {
	if (phase === "idle") return null;
	const lines = {
		applying: "Updating: getting the new version and running migrations. Keep this page open.",
		restarting:
			result?.restart === "dev"
				? "Updated. Reloading the page…"
				: "Updated. Restarting the Web UI; this page reloads when it is back (a few minutes: the image is built first).",
		failed: result?.error || "The update failed.",
		timeout: "The Web UI has not come back yet. See .env-core/data/env-update.log, or rebuild it from the terminal: System → Web UI → Rebuild.",
	};
	const tone = phase === "failed" || phase === "timeout" ? "bg-danger/10 text-danger" : "bg-accent/10 text-fg";
	return (
		<div className={`border-b border-line px-4 py-3 text-xs leading-5 ${tone}`}>
			<p className="m-0">{lines[phase]}</p>
			{result?.log ? (
				<details className="mt-2 text-muted">
					<summary className="cursor-pointer select-none hover:text-fg">Output</summary>
					<pre className="mt-2 max-h-60 overflow-auto whitespace-pre-wrap rounded-lg bg-ink/40 px-3 py-2 font-mono text-[11px] text-fg/90">{result.log}</pre>
				</details>
			) : null}
		</div>
	);
}

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function healthy() {
	try {
		const response = await fetch("/api/health", { cache: "no-store" });
		return response.ok;
	} catch {
		return false;
	}
}

// Develop mode reloads at once. A rebuild first takes the Web UI down, then brings it
// back: wait for both, then reload. Gives up after 15 minutes.
async function waitForRestart(mode, flag) {
	flag.current = "waiting";
	if (mode === "dev") {
		await pause(1500);
		window.location.reload();
		return;
	}
	if (mode !== "rebuild") {
		flag.current = "timeout";
		return;
	}
	const until = Date.now() + RECONNECT_TIMEOUT_MS;
	let wentDown = false;
	while (Date.now() < until && flag.current === "waiting") {
		await pause(2000);
		const up = await healthy();
		if (!up) wentDown = true;
		else if (wentDown) {
			window.location.reload();
			return;
		}
	}
	if (flag.current === "waiting") flag.current = "timeout";
}
