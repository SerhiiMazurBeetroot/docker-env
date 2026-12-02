"use client";

import { useState } from "react";
import { publishedPorts } from "../../lib/containers";
import { IconPlus, IconStop } from "../ui/Icons";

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
			<section className="rounded-xl border border-dashed border-line bg-panel/60 px-4 py-8 text-center text-sm text-muted">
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
		<section className="overflow-hidden rounded-xl border border-line bg-panel/80" aria-label="Containers not managed by docker-env">
			<p className="m-0 px-3 py-2.5 text-[12px] text-muted">
				These run on the docker-env network or from a folder inside docker-env, but no site owns them. They can hold
				ports and hosts your sites need. <span className="text-fg">Stop</span> stops them without removing anything;{" "}
				<span className="text-fg">Add to my sites</span> brings back a site folder that lost its place in the list.
			</p>
			<ul className="m-0 list-none divide-y divide-line border-t border-line p-0">
				{groups.map((group) => {
					const note = notes[group.id];
					const live = group.containers.filter((item) => item.running);
					return (
						<li key={group.id} className="px-3 py-3">
							<div className="flex flex-wrap items-start gap-x-3 gap-y-2">
								<div className="min-w-0 flex-1">
									<p className="m-0 flex items-center gap-2 text-sm font-semibold text-fg">
										<span
											className={`h-1.5 w-1.5 shrink-0 rounded-full ${group.running ? "bg-ok" : "bg-fg/25"}`}
											aria-hidden
										/>
										<span className="truncate">{group.project || group.id}</span>
										<span className="text-xs font-normal text-muted">
											{live.length}/{group.containers.length} running
										</span>
									</p>
									<p className="m-0 mt-0.5 truncate font-mono text-[11px] text-muted" title={group.dir}>
										{group.relDir || group.dir || "Started without Compose"}
									</p>
								</div>
								<div className="flex shrink-0 items-center gap-2">
									{group.site?.canAdd ? (
										<button
											type="button"
											disabled={busy[`${group.id}:add`]}
											onClick={() => act(group, "add")}
											className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-raised px-2.5 py-1 text-[12px] font-semibold text-fg hover:border-accent/40 hover:text-accent disabled:opacity-50"
										>
											<IconPlus className="h-3 w-3" />
											{busy[`${group.id}:add`] ? "Adding…" : "Add to my sites"}
										</button>
									) : null}
									{group.running ? (
										<button
											type="button"
											disabled={busy[`${group.id}:stop`]}
											onClick={() => act(group, "stop")}
											className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-raised px-2.5 py-1 text-[12px] font-semibold text-fg hover:border-danger/40 hover:text-danger disabled:opacity-50"
										>
											<IconStop className="h-3 w-3" />
											{busy[`${group.id}:stop`] ? "Stopping…" : "Stop"}
										</button>
									) : null}
								</div>
							</div>
							<ul className="m-0 mt-2 list-none space-y-1 p-0">
								{group.containers.map((item) => (
									<li key={item.name} className="flex flex-wrap items-baseline gap-x-2 text-[12px]">
										<span className={`font-mono ${item.running ? "text-fg" : "text-muted"}`}>{item.name}</span>
										<span className="truncate text-muted">{item.image}</span>
										{item.running && item.ports ? (
											<span className="truncate font-mono text-[11px] text-warn">{publishedPorts(item.ports)}</span>
										) : null}
									</li>
								))}
							</ul>
							{group.site && !group.site.canAdd && group.site.reason ? (
								<p className="m-0 mt-2 text-[11px] text-muted">Can not be added as a site: {group.site.reason}</p>
							) : null}
							{note ? (
								<p className={`m-0 mt-2 text-[12px] ${note.ok ? "text-ok" : "text-danger"}`}>{note.text}</p>
							) : null}
						</li>
					);
				})}
			</ul>
		</section>
	);
}

