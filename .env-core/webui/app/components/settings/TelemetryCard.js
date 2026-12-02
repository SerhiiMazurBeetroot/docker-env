"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

const EXAMPLE = {
	id: "3f2b6c1e-8a4d-4c7e-9b1a-5d6e7f8a9b0c",
	version: "3.0.0",
	source: "webui",
	os: "darwin",
	arch: "arm64",
	sites: { wordpress: 2, nextjs: 1 },
};

export default function TelemetryCard() {
	const [state, setState] = useState(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");

	useEffect(() => {
		let cancelled = false;
		fetch("/api/settings/telemetry")
			.then((response) => response.json())
			.then((body) => {
				if (!cancelled && body?.ok) setState(body);
			})
			.catch(() => {
				if (!cancelled) setError("Could not read the setting");
			});
		return () => {
			cancelled = true;
		};
	}, []);

	async function toggle(enabled) {
		setBusy(true);
		setError("");
		try {
			const response = await fetch("/api/settings/telemetry", {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ enabled }),
			});
			const body = await response.json();
			if (!response.ok || !body?.ok) throw new Error(body?.error || "Could not save the setting");
			setState(body);
		} catch (err) {
			setError(err.message || "Could not save the setting");
		} finally {
			setBusy(false);
		}
	}

	const enabled = state ? state.enabled : true;
	const lastSent = [state?.lastSent?.webui, state?.lastSent?.cli].filter(Boolean).sort().pop();
	let status = "Checking…";
	if (state) {
		if (!state.enabled) status = "Off. Nothing is sent.";
		else if (!state.configured) status = "On, but this copy has no report address, so nothing is sent.";
		else status = lastSent ? `On. Last report sent ${lastSent} (UTC).` : "On. No report sent yet.";
	}

	return (
		<section className="mt-8 overflow-hidden rounded-2xl border border-line bg-panel/90">
			<div className="border-b border-line px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-muted">
				Usage statistics
			</div>
			<div className="flex min-h-[3.25rem] items-start justify-between gap-3 border-b border-line px-4 py-3.5 text-sm font-medium">
				<span className="min-w-0 flex-1">
					<span className="inline-flex items-center gap-2">Send anonymous usage statistics</span>
					<span className="mt-0.5 block text-xs font-normal leading-5 text-muted">
						One small report a day helps decide what to build next: a random install id, the docker-env
						version, OS, and how many sites of each type you have. No site names, domains, paths, or site
						data.{" "}
						<Link href="/docs/telemetry" className="text-accent underline underline-offset-2 hover:opacity-90">
							What is sent
						</Link>
					</span>
				</span>
				<button
					type="button"
					role="switch"
					aria-checked={enabled}
					aria-label="Send anonymous usage statistics"
					disabled={!state || busy}
					onClick={() => toggle(!enabled)}
					className={`relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition disabled:opacity-60 ${enabled ? "bg-accent" : "bg-fg/15"}`}
				>
					<span
						className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-[left] ${enabled ? "left-4" : "left-0.5"}`}
					/>
				</button>
			</div>
			<div className="space-y-3 px-4 py-4">
				<p className="m-0 text-sm text-fg">{status}</p>
				{error ? <p className="m-0 text-sm text-danger">{error}</p> : null}
				<details className="text-xs text-muted">
					<summary className="cursor-pointer select-none hover:text-fg">
						{state?.lastReport ? "Last report sent" : "Example report"}
					</summary>
					<pre className="mt-2 overflow-x-auto rounded-xl border border-line bg-ink/40 px-3 py-2 font-mono text-[11px] leading-5 text-fg/90">
						{JSON.stringify(state?.lastReport || EXAMPLE, null, 2)}
					</pre>
				</details>
				<p className="m-0 text-xs text-muted">
					You can also turn it off with <code className="font-mono">DOCKER_ENV_TELEMETRY=false</code> or{" "}
					<code className="font-mono">DO_NOT_TRACK=1</code> in your shell.
				</p>
			</div>
		</section>
	);
}
