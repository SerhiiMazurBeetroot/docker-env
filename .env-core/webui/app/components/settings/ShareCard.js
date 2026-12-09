"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useSnapshot } from "../snapshot/SnapshotProvider";

export default function ShareCard() {
	const { projects } = useSnapshot();
	const [enabled, setEnabled] = useState(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const shared = (projects || []).filter((item) => item.share?.url);

	useEffect(() => {
		let cancelled = false;
		fetch("/api/settings/share")
			.then((response) => response.json())
			.then((body) => {
				if (!cancelled && body?.ok) setEnabled(!!body.enabled);
			})
			.catch(() => {
				if (!cancelled) setError("Could not read the setting");
			});
		return () => {
			cancelled = true;
		};
	}, []);

	async function toggle(next) {
		setBusy(true);
		setError("");
		try {
			const response = await fetch("/api/settings/share", {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ enabled: next }),
			});
			const body = await response.json();
			if (!response.ok || !body?.ok) throw new Error(body?.error || "Could not save the setting");
			setEnabled(!!body.enabled);
		} catch (err) {
			setError(err.message || "Could not save the setting");
		} finally {
			setBusy(false);
		}
	}

	let status = "Checking…";
	if (enabled === false) status = "Off. Sites can't be shared.";
	else if (enabled) status = "On. A running site's page has a Share button.";

	return (
		<section className="overflow-hidden rounded-2xl border border-line bg-panel/90">
			<div className="border-b border-line px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-muted">Share links</div>
			<div className="flex min-h-[3.25rem] items-start justify-between gap-3 border-b border-line px-4 py-3.5 text-sm font-medium">
				<span className="min-w-0 flex-1">
					Allow share links
					<span className="mt-0.5 block text-xs font-normal leading-5 text-muted">
						Gives a running site a temporary public https address, to show it to a client or receive webhooks. It runs a
						Cloudflare quick tunnel: no account needed, but the site&apos;s traffic goes through Cloudflare, and anyone with
						the link can open the site while it is shared.{" "}
						<Link href="/docs/web-ui#share-a-site" className="text-accent underline underline-offset-2 hover:opacity-90">
							How it works
						</Link>
					</span>
				</span>
				<button
					type="button"
					role="switch"
					aria-checked={!!enabled}
					aria-label="Allow share links"
					disabled={enabled === null || busy}
					onClick={() => toggle(!enabled)}
					className={`relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition disabled:opacity-60 ${enabled ? "bg-accent" : "bg-fg/15"}`}
				>
					<span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-[left] ${enabled ? "left-4" : "left-0.5"}`} />
				</button>
			</div>
			<div className="space-y-3 px-4 py-4">
				<p className="m-0 text-sm text-fg">{status}</p>
				{error ? <p className="m-0 text-sm text-danger">{error}</p> : null}
				{shared.length ? (
					<div className="rounded-xl border border-warn/40 bg-warn/10 px-3 py-2.5 text-sm">
						<p className="m-0 font-semibold text-warn">
							{shared.length === 1 ? "1 site is shared now" : `${shared.length} sites are shared now`}
							{enabled === false ? " (turning this off doesn't close open links)" : ""}
						</p>
						<ul className="m-0 mt-1.5 grid gap-1 p-0">
							{shared.map((item) => (
								<li key={item.domain} className="flex flex-wrap items-baseline gap-x-2 text-xs">
									<Link href={`/?site=${encodeURIComponent(item.domain)}`} className="font-semibold text-fg hover:text-accent">
										{item.domain}
									</Link>
									<span className="break-all font-mono text-muted">{item.share.url}</span>
								</li>
							))}
						</ul>
					</div>
				) : null}
				<p className="m-0 text-xs text-muted">
					A link stops when you press Stop sharing, or when the site stops or is deleted. Each new link has a new random
					address.
				</p>
			</div>
		</section>
	);
}
