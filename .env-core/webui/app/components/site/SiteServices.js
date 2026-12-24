"use client";

import { useCallback, useEffect, useState } from "react";
import { useSiteActions } from "../actions/SiteActionsProvider";
import { IconCheck, IconCopy, IconExternal, Spinner } from "../ui/Icons";
import { Panel } from "./pageParts";

/*
 * Site page → Containers → Extra services: containers docker-env can add to any site. A switch
 * adds or removes one; while it is on, what the site's code needs to connect is under it.
 */
export default function SiteServices({ project }) {
	const { busy, run } = useSiteActions();
	const domain = project.domain;
	const [info, setInfo] = useState(null);
	const [error, setError] = useState("");
	const action = busy[domain] || "";

	const load = useCallback(() => {
		fetch(`/api/projects/${encodeURIComponent(domain)}/services`, { cache: "no-store" })
			.then((response) => response.json())
			.then((body) => {
				if (!body?.ok) throw new Error(body?.error || "Could not read the extra services");
				setInfo(body);
				setError("");
			})
			.catch((err) => setError(err.message || "Could not read the extra services"));
	}, [domain]);

	useEffect(() => {
		load();
	}, [load]);

	async function toggle(item) {
		const done = await run.extraService(domain, item.id, !item.on, load);
		// Its address has to be in the hosts file to open. Off again, the name stays there: harmless.
		if (done && !item.on && item.id !== "memcached") await run.hosts("add", domain);
	}

	return (
		<Panel title="Extra services" hint="Containers docker-env adds next to the site's own. They start and stop with it.">
			{error ? <p className="m-0 border-b border-line px-4 py-3 text-sm text-danger">{error}</p> : null}
			{!info && !error ? (
				<p className="m-0 flex items-center gap-2 px-4 py-3 text-sm text-muted">
					<Spinner className="h-3.5 w-3.5" /> Reading services…
				</p>
			) : null}
			{info ? (
				<ul className="m-0 list-none p-0">
					{info.services.map((item, index) => (
						<li key={item.id} className={`px-4 py-3 text-sm ${index < info.services.length - 1 ? "border-b border-line" : ""}`}>
							<Service item={item} action={action} onToggle={() => toggle(item)} />
						</li>
					))}
				</ul>
			) : null}
		</Panel>
	);
}

function Service({ item, action, onToggle }) {
	const working = action === `${item.id} on` || action === `${item.id} off`;
	const blocked = !item.on && item.blocked;
	return (
		<>
			<div className="flex items-start justify-between gap-4">
				<div className="min-w-0">
					<p className="m-0 flex flex-wrap items-center gap-x-2 gap-y-1">
						<span className="font-semibold text-fg">{item.label}</span>
						{item.on && item.url ? (
							<a
								href={item.url}
								target="_blank"
								rel="noreferrer"
								className="inline-flex items-center gap-1 text-[12px] font-semibold text-accent no-underline hover:underline"
							>
								Open <IconExternal className="h-3 w-3" />
							</a>
						) : null}
					</p>
					<p className="m-0 mt-0.5 text-xs text-muted">
						{working ? <span className="text-accent">{action.endsWith(" on") ? "Turning on…" : "Turning off…"}</span> : blocked || item.about}
					</p>
				</div>
				<button
					type="button"
					role="switch"
					aria-checked={item.on}
					aria-busy={working}
					aria-label={item.label}
					disabled={!!action || !!blocked}
					title={blocked || undefined}
					onClick={onToggle}
					className={`relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 disabled:opacity-50 ${item.on ? "bg-accent" : "bg-fg/15"}`}
				>
					<span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-[left] ${item.on ? "left-4" : "left-0.5"}`} />
				</button>
			</div>
			{item.on && item.connect.length ? (
				<dl className="m-0 mt-2 grid gap-1 rounded-xl border border-line bg-raised px-3 py-2">
					{item.connect.map((row) => (
						<Connect key={row.name} row={row} />
					))}
				</dl>
			) : null}
			{item.on && item.note ? <p className="m-0 mt-2 text-xs text-warn">{item.note}</p> : null}
		</>
	);
}

// One value to copy. A key is hidden until asked for; copying it works without showing it.
function Connect({ row }) {
	const [shown, setShown] = useState(false);
	const [copied, setCopied] = useState(false);
	async function copy() {
		try {
			await navigator.clipboard.writeText(row.value);
			setCopied(true);
			setTimeout(() => setCopied(false), 1500);
		} catch {
			// clipboard not available
		}
	}
	return (
		<div className="flex flex-wrap items-center gap-x-3">
			<dt className="w-24 shrink-0 text-xs text-muted">{row.name}</dt>
			<dd className="m-0 flex min-w-0 flex-[1_1_10rem] items-center gap-1.5">
				<span className="min-w-0 break-all font-mono text-[12px]">{row.secret && !shown ? "••••••••" : row.value}</span>
				{row.secret ? (
					<button
						type="button"
						onClick={() => setShown((value) => !value)}
						aria-label={`${shown ? "Hide" : "Show"} ${row.name}`}
						className="shrink-0 rounded px-1 text-[11px] font-semibold text-muted hover:bg-accent/15 hover:text-accent"
					>
						{shown ? "Hide" : "Show"}
					</button>
				) : null}
				<button
					type="button"
					onClick={copy}
					title={`Copy ${row.name}`}
					aria-label={`Copy ${row.name}`}
					className="shrink-0 rounded p-1 text-muted hover:bg-accent/15 hover:text-accent"
				>
					{copied ? <IconCheck className="h-3.5 w-3.5" /> : <IconCopy className="h-3.5 w-3.5" />}
				</button>
			</dd>
		</div>
	);
}
