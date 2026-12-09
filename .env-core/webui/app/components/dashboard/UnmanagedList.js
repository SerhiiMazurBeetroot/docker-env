"use client";

import { useState } from "react";
import { publishedPorts } from "../../lib/containers";
import { IconPlus, IconStop } from "../ui/Icons";
import CardButton from "../ui/CardButton";

// Containers next to the sites that docker-env does not manage (lib/unmanaged.js), shown
// in place of the site cards when Status is "Not managed".
export default function UnmanagedList({ groups = [], total = 0, query = "", onShowAll }) {
	const [busy, setBusy] = useState({});
	const [notes, setNotes] = useState({});

	async function act(group, action) {
		const key = `${group.id}:${action}`;
		setBusy((current) => ({ ...current, [key]: true }));
		setNotes((current) => ({ ...current, [group.id]: null }));
		try {
			const response = await fetch(`/api/unmanaged/${encodeURIComponent(group.id)}/${action}`, { method: "POST" });
			const body = await response.json().catch(() => ({}));
			if (!response.ok || !body.ok) throw new Error(body.error || `Could not ${action === "add" ? "add the site" : "stop the containers"}`);
			const text =
				action === "add"
					? `Added ${body.domain} to your sites.`
					: body.stopped?.length
						? `Stopped ${body.stopped.length} container${body.stopped.length === 1 ? "" : "s"}.`
						: "Nothing was running.";
			setNotes((current) => ({ ...current, [group.id]: { ok: true, text } }));
		} catch (err) {
			setNotes((current) => ({ ...current, [group.id]: { ok: false, text: err.message } }));
		} finally {
			setBusy((current) => ({ ...current, [key]: false }));
		}
	}

	if (!groups.length) {
		return (
			<section className="rounded-2xl border border-dashed border-line bg-panel/60 px-6 py-12 text-center text-muted">
				{total ? (
					<p className="m-0">No container group matches “{query.trim()}”.</p>
				) : (
					<>
						<p className="m-0 text-fg">Every container next to your sites belongs to a site.</p>
						{onShowAll ? (
							<button type="button" onClick={onShowAll} className="mt-3 text-[13px] font-semibold text-accent hover:opacity-90">
								Show all sites
							</button>
						) : null}
					</>
				)}
			</section>
		);
	}

	return (
		<section aria-label="Containers not managed by docker-env">
			<p className="m-0 mb-3 max-w-3xl text-[12px] leading-5 text-muted">
				These run on the docker-env network or from a folder inside docker-env, but no site owns them. They can hold
				ports and hosts your sites need. <span className="text-fg">Stop</span> stops them without removing anything;{" "}
				<span className="text-fg">Add to my sites</span> brings back a site folder that lost its place in the list.
			</p>
			<div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,17.5rem),1fr))] gap-3">
				{groups.map((group) => (
					<UnmanagedCard
						key={group.id}
						group={group}
						note={notes[group.id]}
						adding={busy[`${group.id}:add`]}
						stopping={busy[`${group.id}:stop`]}
						onAct={(action) => act(group, action)}
					/>
				))}
			</div>
		</section>
	);
}

// Same frame as a site tile (SiteCard, grid layout): light, name, folder and a tag on top,
// status line, the containers, then the actions in the footer.
function UnmanagedCard({ group, note, adding, stopping, onAct }) {
	const live = group.containers.filter((item) => item.running).length;
	return (
		<article
			aria-label={`${group.project || group.id}, ${group.running ? "running" : "stopped"}, not managed`}
			className="relative flex min-w-0 flex-col gap-3 rounded-2xl border border-line bg-panel/90 p-3.5 transition hover:border-accent/40"
		>
			<header className="flex items-start gap-2.5">
				<span className={`led mt-1.5 shrink-0 ${group.running ? "led-on bg-ok" : "bg-muted/60"}`} />
				<div className="min-w-0 flex-1">
					<h3 className="m-0 truncate font-display text-[15px] font-semibold leading-snug text-fg">{group.project || group.id}</h3>
					<p className="m-0 truncate font-mono text-[12px] text-muted" title={group.dir}>
						{group.relDir || group.dir || "Started without Compose"}
					</p>
				</div>
				<span className="shrink-0 rounded-md bg-warn/10 px-2 py-0.5 font-mono text-[11px] font-medium text-warn">not managed</span>
			</header>

			<div className="flex items-center gap-2 text-[12px]">
				<span className={`font-semibold ${group.running ? "text-ok" : "text-muted"}`}>{group.running ? "Running" : "Stopped"}</span>
				<span className="ml-auto font-mono text-muted">
					{live}/{group.containers.length} containers
				</span>
			</div>

			<ul className="m-0 grid list-none gap-1.5 rounded-xl bg-fg/[0.04] p-2.5">
				{group.containers.map((item) => (
					<li key={item.name} className="min-w-0 text-[12px]">
						<p className="m-0 flex items-center gap-1.5">
							<span className={`h-1.5 w-1.5 shrink-0 rounded-full ${item.running ? "bg-ok" : "bg-muted/50"}`} aria-hidden />
							<span className={`truncate font-mono ${item.running ? "text-fg" : "text-muted"}`} title={item.name}>
								{item.name}
							</span>
						</p>
						<p className="m-0 truncate pl-3 text-[11px] text-muted" title={item.image}>
							{item.image}
							{item.running && item.ports ? <span className="font-mono text-warn"> · {publishedPorts(item.ports)}</span> : null}
						</p>
					</li>
				))}
			</ul>

			{group.site && !group.site.canAdd && group.site.reason ? (
				<p className="m-0 text-[11px] leading-5 text-muted">Can not be added as a site: {group.site.reason}</p>
			) : null}
			{note ? <p className={`m-0 text-[12px] ${note.ok ? "text-ok" : "text-danger"}`}>{note.text}</p> : null}

			<footer className="mt-auto flex items-center gap-1.5 border-t border-line pt-3">
				{group.running ? (
					<CardButton label="Stop" tone="stop" icon={<IconStop className="h-3 w-3" />} loading={stopping} disabled={stopping} onClick={() => onAct("stop")} />
				) : null}
				{group.site?.canAdd ? (
					<CardButton label="Add to my sites" icon={<IconPlus className="h-3 w-3" />} loading={adding} disabled={adding} onClick={() => onAct("add")} />
				) : null}
				{!group.running && !group.site?.canAdd ? <span className="text-[12px] text-muted">Stopped, nothing to do.</span> : null}
			</footer>
		</article>
	);
}

