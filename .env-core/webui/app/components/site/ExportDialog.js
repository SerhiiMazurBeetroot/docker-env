"use client";

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { SNAPSHOT_HOLDS } from "../../lib/snapshots";
import { IconClose, Spinner } from "../ui/Icons";
import useScrollLock from "../ui/useScrollLock";

function size(bytes) {
	const units = ["B", "KB", "MB", "GB", "TB"];
	let value = Number(bytes) || 0;
	let unit = 0;
	while (value >= 1024 && unit < units.length - 1) {
		value /= 1024;
		unit += 1;
	}
	return unit === 0 ? `${value} ${units[unit]}` : `${value.toFixed(1)} ${units[unit]}`;
}

function when(created) {
	const date = new Date(created);
	return Number.isNaN(date.getTime()) ? created : date.toLocaleString();
}

/*
 * Site page → ⋯ → Export: packs the site (files, database, versions) into one
 * .docker-env.tar to download, and lists the site's earlier exports. The export runs in
 * the console (onExport); the list reloads when it is done.
 */
export default function ExportDialog({ project, open, busy, onClose, onExport }) {
	const [state, setState] = useState(null);
	const [error, setError] = useState("");
	const [running, setRunning] = useState(false);

	const load = useCallback(() => {
		return fetch(`/api/projects/${encodeURIComponent(project.domain)}/exports`, { cache: "no-store" })
			.then((response) => response.json())
			.then((body) => {
				if (!body.ok) throw new Error(body.error || "Could not list the exports");
				setState(body);
				setError("");
			})
			.catch((err) => setError(err.message || "Could not list the exports"));
	}, [project.domain]);

	useEffect(() => {
		if (!open) return undefined;
		load();
		function onKey(event) {
			if (event.key === "Escape") onClose?.();
		}
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [open, onClose, load]);

	useScrollLock(open);

	if (!open || typeof document === "undefined") return null;

	const blocked = state?.dbType && !state.dbRunning ? "Start the site first: the export includes its database." : "";
	const locked = running || !!busy || !!state?.busy;

	function exportNow() {
		setRunning(true);
		onExport?.(project.domain, () => {
			setRunning(false);
			load();
		});
	}

	async function remove(file) {
		if (!window.confirm(`Delete ${file}?\n\nThe file is removed from this computer. Copies you downloaded are kept.`)) return;
		const response = await fetch(`/api/exports/${encodeURIComponent(file)}`, { method: "DELETE" });
		if (!response.ok) setError("Could not delete the export");
		load();
	}

	return createPortal(
		<div className="fixed inset-0 z-50 flex items-center justify-center p-4">
			<button type="button" className="absolute inset-0 bg-ink/70" aria-label="Close" onClick={onClose} />
			<section
				role="dialog"
				aria-modal="true"
				aria-labelledby="export-title"
				className="relative z-10 flex max-h-[calc(100vh-2rem)] w-full max-w-lg flex-col rounded-2xl border border-line bg-panel p-5 shadow-card"
			>
				<div className="mb-4 flex items-start justify-between gap-3">
					<div className="min-w-0">
						<h2 id="export-title" className="m-0 text-lg font-extrabold tracking-tight">
							Export {project.domain}
						</h2>
						<p className="m-0 mt-0.5 text-[13px] text-muted">One file to move the site to another computer, or keep as a copy.</p>
					</div>
					<button type="button" onClick={onClose} className="rounded-lg p-1.5 text-muted hover:bg-raised hover:text-fg" aria-label="Close">
						<IconClose />
					</button>
				</div>

				<ul className="m-0 grid list-none gap-1.5 rounded-xl bg-fg/[0.04] p-3 text-[13px] text-fg/90">
					<li>Holds {SNAPSHOT_HOLDS[project.type] || "the site's files"}, and the site&apos;s versions.</li>
					<li>
						On another computer with docker-env: <span className="font-semibold">New site → Import from a file</span>. It makes the site
						with the same versions, under any name, and moves the address in the database to the new one.
					</li>
					<li>Anyone with the file has the site&apos;s content and database, so share it like you would a backup.</li>
				</ul>

				{blocked ? <p className="m-0 mt-3 text-sm text-warn">{blocked}</p> : null}
				{error ? <p className="m-0 mt-3 text-sm text-danger">{error}</p> : null}

				<div className="mt-4 flex justify-end gap-2">
					<button type="button" onClick={onClose} className="rounded-lg px-3 py-1.5 text-sm text-muted hover:text-fg">
						Close
					</button>
					<button
						type="button"
						onClick={exportNow}
						disabled={locked || !!blocked || !state?.supported}
						className="inline-flex h-9 items-center gap-2 rounded-lg bg-accent px-3.5 text-sm font-semibold text-ink hover:brightness-110 disabled:opacity-50"
					>
						{running ? <Spinner className="h-4 w-4" /> : null}
						{running ? "Exporting…" : "Export now"}
					</button>
				</div>

				<div className="mt-5 min-h-0 overflow-y-auto border-t border-line pt-4">
					<p className="m-0 mb-2 font-mono text-[10px] uppercase tracking-[0.12em] text-muted">Exports of this site</p>
					{state == null ? (
						<p className="m-0 flex items-center gap-2 text-sm text-muted">
							<Spinner className="h-4 w-4" /> Loading…
						</p>
					) : state.exports.length === 0 ? (
						<p className="m-0 text-sm text-muted">None yet.</p>
					) : (
						<ul className="m-0 grid list-none gap-1.5 p-0">
							{state.exports.map((item) => (
								<li
									key={item.file}
									className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-line px-3 py-2 text-[13px]"
								>
									<span className="min-w-0 flex-1">
										<span className="block truncate font-mono text-[12px] text-fg" title={item.file}>
											{item.file}
										</span>
										<span className="text-[11px] text-muted">
											{when(item.created)} · {size(item.size)}
										</span>
									</span>
									<a
										href={`/api/exports/${encodeURIComponent(item.file)}`}
										download={item.file}
										className="rounded-md border border-line px-2 py-0.5 text-[12px] font-semibold text-fg no-underline hover:border-accent/50 hover:text-accent"
									>
										Download
									</a>
									<button
										type="button"
										onClick={() => remove(item.file)}
										className="rounded-md px-2 py-0.5 text-[12px] font-semibold text-muted hover:text-danger"
									>
										Delete
									</button>
								</li>
							))}
						</ul>
					)}
					{state?.exports?.length ? (
						<p className="m-0 mt-2 text-[11px] text-muted">
							Kept in <span className="font-mono">.env-core/data/exports/</span>, outside the site&apos;s files.
						</p>
					) : null}
				</div>
			</section>
		</div>,
		document.body,
	);
}
