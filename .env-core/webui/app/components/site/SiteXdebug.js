"use client";

import { useCallback, useEffect, useState } from "react";
import { xdebugSupported } from "../../lib/xdebug";
import { useConfirm } from "../ui/Dialog";
import { IconCheck, IconCopy } from "../ui/Icons";
import { useSiteActions } from "../actions/SiteActionsProvider";
import { Row } from "./pageParts";

/*
 * Overview → At a glance → Xdebug (PHP sites). On: XDEBUG_MODE=debug in the site's .env and
 * the app container recreated, seconds. The first time, a site whose image has no Xdebug
 * gets it added to its Dockerfile and is rebuilt once, after the user confirms.
 */
export default function SiteXdebug({ project }) {
	const { busy, run } = useSiteActions();
	const [info, setInfo] = useState(null);
	const [error, setError] = useState("");
	const [confirm, confirmDialog] = useConfirm();
	const supported = xdebugSupported(project.type);
	const action = busy[project.domain];
	const domain = project.domain;

	const load = useCallback(async () => {
		try {
			const response = await fetch(`/api/projects/${encodeURIComponent(domain)}/xdebug`, { cache: "no-store" });
			const body = await response.json();
			if (!body?.ok) throw new Error(body?.error || "Could not read the Xdebug state");
			setInfo(body);
			setError("");
		} catch (err) {
			setError(err.message || "Could not read the Xdebug state");
		}
	}, [domain]);

	useEffect(() => {
		if (!supported) return undefined;
		let cancelled = false;
		fetch(`/api/projects/${encodeURIComponent(domain)}/xdebug`, { cache: "no-store" })
			.then((response) => response.json())
			.then((body) => {
				if (cancelled) return;
				if (body?.ok) setInfo(body);
				else setError(body?.error || "Could not read the Xdebug state");
			})
			.catch(() => {
				if (!cancelled) setError("Could not read the Xdebug state");
			});
		return () => {
			cancelled = true;
		};
	}, [domain, supported, project.running]);

	if (!supported) return null;

	const on = Boolean(info?.on);
	const running = Boolean(project.running);
	const needsBuild = info && info.installed === false;
	const working = action === "xdebug on" || action === "xdebug off" || action === "rebuild";
	const disabled = !info || !!action || (!on && !running);

	async function toggle() {
		if (on) {
			await run.xdebug(domain, "off", { onFinish: load });
			return;
		}
		if (needsBuild) {
			const ok = await confirm({
				title: "Add Xdebug to this site?",
				message: [
					"Its image has no Xdebug yet. docker-env adds it to the site's Dockerfile and rebuilds the site once: a few minutes.",
					"After that, turning Xdebug on or off takes seconds. If the rebuild fails, the site is put back as it was.",
				],
				confirmLabel: "Add and turn on",
			});
			if (!ok) return;
		}
		await run.xdebug(domain, "on", { rebuild: needsBuild, onFinish: load });
	}

	let note = "";
	if (error) note = error;
	else if (!info) note = "";
	else if (on) note = `PHP stops at your IDE's breakpoints. Listen on port ${info.port}; pages are a little slower while it is on.`;
	else if (!running) note = "Start the site to turn it on.";
	else if (needsBuild) note = "Not in this site's image yet: turning it on rebuilds the site once.";
	else note = "Turn it on to stop at your IDE's breakpoints. While off, it costs nothing.";

	return (
		<>
			<Row
				label="Xdebug"
				warn={Boolean(error)}
				note={note}
				action={
					<button
						type="button"
						role="switch"
						aria-checked={info ? on : undefined}
						aria-busy={!info || working}
						aria-label={info ? "Xdebug" : "Xdebug (reading its state)"}
						disabled={disabled}
						title={!on && !running ? "Start the site first" : undefined}
						onClick={toggle}
						className={`relative top-1 h-5 w-9 shrink-0 rounded-full transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 disabled:opacity-50 ${on ? "bg-accent" : "bg-fg/15"}`}
					>
						<span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-[left] ${on ? "left-4" : "left-0.5"}`} />
					</button>
				}
			>
				{!info && !error ? (
					<span className="text-muted">…</span>
				) : working ? (
					<span className="text-accent">{action === "xdebug off" ? "Turning off…" : "Turning on…"}</span>
				) : on ? (
					<span className="font-semibold text-accent">On</span>
				) : (
					<span className="text-muted">Off</span>
				)}
				{on && info?.mappings?.length ? (
					<div className="mt-1.5 grid gap-1">
						<span className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted">Path mapping for your IDE</span>
						{info.mappings.map((item) => (
							<Mapping key={item.container} item={item} />
						))}
					</div>
				) : null}
			</Row>
			{confirmDialog}
		</>
	);
}

function Mapping({ item }) {
	const [copied, setCopied] = useState(false);
	const text = `${item.container} → ${item.local}`;
	async function copy() {
		try {
			await navigator.clipboard.writeText(JSON.stringify({ [item.container]: item.local }));
			setCopied(true);
			setTimeout(() => setCopied(false), 1500);
		} catch {
			// clipboard not available
		}
	}
	return (
		<span className="flex min-w-0 items-center gap-1.5">
			<span className="min-w-0 truncate font-mono text-[12px]" title={text}>
				{text}
			</span>
			<button
				type="button"
				onClick={copy}
				className="shrink-0 rounded p-1 text-muted hover:bg-accent/15 hover:text-accent"
				title="Copy as a VS Code pathMappings entry"
				aria-label={`Copy path mapping ${item.container}`}
			>
				{copied ? <IconCheck className="h-3.5 w-3.5" /> : <IconCopy className="h-3.5 w-3.5" />}
			</button>
		</span>
	);
}
