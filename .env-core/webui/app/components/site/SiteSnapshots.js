"use client";

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { versionSummary } from "../../lib/projects";
import { cachedSiteData, rememberSiteData } from "../../lib/siteCache";
import { SNAPSHOT_HOLDS, cleanSnapshotName, formatBytes, versionChanges } from "../../lib/snapshots";
import { CardButton } from "../dashboard/SiteCard";
import { IconClose, IconPlus, IconRestart, IconTrash, IconWarn, Spinner } from "../ui/Icons";
import useScrollLock from "../ui/useScrollLock";

/*
 * Site page → Snapshots: the site's files and database saved as they are now, to go back
 * to later (before a plugin update, a migration, an experiment). The list is read from
 * disk (GET /api/projects/<domain>/snapshots); taking, restoring and deleting run in the
 * console through onRun(action, domain, body, onFinish).
 */
export default function SiteSnapshots({ project, busy, onRun }) {
	const domain = project.domain;
	const key = `/api/projects/${encodeURIComponent(domain)}/snapshots`;
	const [info, setInfo] = useState(() => cachedSiteData(key) ?? null);
	const [error, setError] = useState("");
	const [name, setName] = useState("");
	const [restoring, setRestoring] = useState(null);
	const [running, setRunning] = useState("");

	const load = useCallback(() => {
		fetch(key, { cache: "no-store" })
			.then((response) => response.json())
			.then((body) => {
				if (!body?.ok) throw new Error(body?.error || "Could not read the snapshots");
				setError("");
				rememberSiteData(key, body);
				setInfo(body);
			})
			.catch((err) => setError(err.message || "Could not read the snapshots"));
	}, [key]);

	// Read again on Start and Stop: the database's running state decides what is allowed.
	useEffect(() => {
		load();
	}, [load, project.running]);

	async function run(action, body) {
		setRunning(body?.id ? `${action}:${body.id}` : action);
		await onRun?.(action, domain, body, () => load());
		setRunning("");
	}

	if (error && !info) return <p className="m-0 text-sm text-danger">{error}</p>;
	if (!info) {
		return (
			<p className="m-0 flex items-center gap-2 text-sm text-muted">
				<Spinner className="h-4 w-4" /> Loading snapshots…
			</p>
		);
	}
	if (!info.supported) {
		return (
			<p className="m-0 rounded-2xl border border-dashed border-line bg-panel/60 px-6 py-10 text-center text-sm text-muted">
				{project.type} sites have no snapshots: their data is not in the site&apos;s files.
			</p>
		);
	}

	const siteBusy = !!busy[domain] || info.busy || !!running;
	const blocked = info.dbType && !info.dbRunning ? "Start the site first: snapshots include its database." : "";
	const holds = SNAPSHOT_HOLDS[project.type] || "the site's files";
	const snapshots = info.snapshots || [];

	return (
		<div className="grid gap-5">
			<section className="overflow-hidden rounded-2xl border border-line bg-panel/90">
				<div className="border-b border-line px-4 py-3">
					<p className="m-0 text-sm font-semibold">Take a snapshot</p>
					<p className="m-0 mt-0.5 text-xs text-muted">
						Saves {holds} as they are now. Restore it later to go back, for example after a plugin update that went wrong.
					</p>
				</div>
				<form
					className="flex flex-wrap items-center gap-2 px-4 py-3"
					onSubmit={(event) => {
						event.preventDefault();
						if (siteBusy || blocked) return;
						run("create", { name: cleanSnapshotName(name) }).then(() => setName(""));
					}}
				>
					<input
						value={name}
						onChange={(event) => setName(event.target.value)}
						maxLength={80}
						placeholder="Name (optional), e.g. before plugin update"
						aria-label="Snapshot name"
						className="h-8 min-w-0 flex-[1_1_16rem] rounded-lg border border-line bg-raised px-3 text-sm outline-none focus:border-accent/50"
					/>
					<span title={blocked || undefined}>
						<button
							type="submit"
							disabled={siteBusy || !!blocked}
							className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-accent px-3 text-[12px] font-semibold text-ink hover:brightness-110 disabled:pointer-events-none disabled:opacity-40"
						>
							{running === "create" ? <Spinner className="h-3.5 w-3.5" /> : <IconPlus />}
							Take snapshot
						</button>
					</span>
					{blocked ? <span className="w-full text-[12px] text-warn">{blocked}</span> : null}
				</form>
			</section>

			<section className="overflow-hidden rounded-2xl border border-line bg-panel/90">
				<div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-muted">
					<span>Snapshots</span>
					{snapshots.length ? (
						<span className="normal-case tracking-normal">
							{snapshots.length} · {formatBytes(info.total)}
						</span>
					) : null}
				</div>
				{snapshots.length ? (
					<ul className="m-0 list-none p-0">
						{snapshots.map((item, index) => (
							<SnapshotRow
								key={item.id}
								item={item}
								versionsNow={project.versions || {}}
								last={index === snapshots.length - 1}
								disabled={siteBusy}
								blocked={item.database ? blocked : ""}
								deleting={running === `delete:${item.id}`}
								restoringNow={running === `restore:${item.id}`}
								onRestore={() => setRestoring(item)}
								onDelete={() => {
									if (window.confirm(`Delete the snapshot "${snapshotTitle(item)}"?\n\nIts files and database copy are removed. This can not be undone.`)) {
										run("delete", { id: item.id });
									}
								}}
							/>
						))}
					</ul>
				) : (
					<p className="m-0 px-4 py-6 text-center text-sm text-muted">No snapshots yet.</p>
				)}
				<p className="m-0 border-t border-line px-4 py-2.5 text-[11px] text-muted">
					Kept in <span className="font-mono">.env-core/data/snapshots/{domain}/</span>, outside the site&apos;s files. Deleting the site keeps them.
				</p>
			</section>

			{/* A new dialog per snapshot, so "save the current state first" starts checked each time. */}
			<RestoreDialog
				key={restoring?.id || "none"}
				project={project}
				item={restoring}
				onClose={() => setRestoring(null)}
				onRestore={(item, backup) => {
					setRestoring(null);
					run("restore", { id: item.id, backup });
				}}
			/>
		</div>
	);
}

function snapshotTitle(item) {
	return item.name || formatWhen(item.created) || item.id;
}

function formatWhen(iso) {
	if (!iso) return "";
	const date = new Date(iso);
	return Number.isNaN(date.getTime()) ? iso : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function SnapshotRow({ item, versionsNow, last, disabled, blocked, deleting, restoringNow, onRestore, onDelete }) {
	const changes = versionChanges(item.versions, versionsNow);
	const holds = [item.files === "." ? "project files" : item.files, item.database ? "database" : ""].filter(Boolean).join(" + ");
	const versions = versionSummary(item.versions);
	return (
		<li className={`flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 ${last ? "" : "border-b border-line"}`}>
			<div className="min-w-0 flex-[1_1_18rem]">
				<p className="m-0 flex flex-wrap items-center gap-2 text-sm">
					<span className="font-semibold">{snapshotTitle(item)}</span>
					{item.auto ? (
						<span className="rounded-md bg-fg/[0.06] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted">automatic</span>
					) : null}
				</p>
				<p className="m-0 mt-0.5 font-mono text-[11px] text-muted">
					{item.name ? `${formatWhen(item.created)} · ` : ""}
					{formatBytes(item.size)} · {holds}
					{versions ? ` · ${versions}` : ""}
				</p>
				{changes.length ? (
					<p className="m-0 mt-1 flex items-start gap-1 text-[11px] text-warn">
						<IconWarn className="mt-px h-3 w-3 shrink-0" />
						<span>
							Taken with {changes.map((change) => `${change.key.replace(/_VERSION$/, "").replace("WP", "WordPress")} ${change.then}`).join(", ")}; a restore keeps
							the current versions.
						</span>
					</p>
				) : null}
			</div>
			<div className="flex shrink-0 items-center gap-1.5">
				<span title={blocked || undefined}>
					<CardButton label="Restore" icon={<IconRestart />} disabled={disabled || !!blocked} loading={restoringNow} onClick={onRestore} />
				</span>
				<CardButton label="Delete snapshot" icon={<IconTrash />} tone="stop" iconOnly disabled={disabled} loading={deleting} onClick={onDelete} />
			</div>
		</li>
	);
}

function RestoreDialog({ project, item, onClose, onRestore }) {
	const [backup, setBackup] = useState(true);
	const open = !!item;

	useEffect(() => {
		if (!open) return undefined;
		function onKey(event) {
			if (event.key === "Escape") onClose?.();
		}
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [open, onClose]);

	useScrollLock(open);

	if (!open || typeof document === "undefined") return null;
	const holds = SNAPSHOT_HOLDS[project.type] || "the site's files";

	return createPortal(
		<div className="fixed inset-0 z-50 flex items-center justify-center p-4">
			<button type="button" className="absolute inset-0 bg-ink/70" aria-label="Close" onClick={onClose} />
			<form
				role="dialog"
				aria-modal="true"
				aria-labelledby="restore-title"
				onSubmit={(event) => {
					event.preventDefault();
					onRestore?.(item, backup);
				}}
				className="relative z-10 w-full max-w-md rounded-2xl border border-line bg-panel p-5 shadow-card"
			>
				<div className="mb-4 flex items-start justify-between gap-3">
					<div className="min-w-0">
						<h2 id="restore-title" className="m-0 text-lg font-extrabold tracking-tight">
							Restore {project.domain}?
						</h2>
						<p className="m-0 mt-0.5 truncate text-[13px] text-muted">To “{snapshotTitle(item)}”</p>
					</div>
					<button type="button" onClick={onClose} className="rounded-lg p-1.5 text-muted hover:bg-raised hover:text-fg" aria-label="Close">
						<IconClose />
					</button>
				</div>

				<ul className="m-0 grid list-none gap-1.5 rounded-xl bg-fg/[0.04] p-3 text-[13px] text-fg/90">
					<li>Replaces {holds} with the snapshot&apos;s. Changes made since then are lost.</li>
					<li>Docker settings and versions stay as they are.</li>
					<li>Progress shows in the console.</li>
				</ul>

				<label className="mt-4 flex items-start gap-2 text-sm">
					<input type="checkbox" checked={backup} onChange={(event) => setBackup(event.target.checked)} className="mt-0.5 accent-[rgb(var(--accent))]" />
					<span>
						Save the current state first
						<span className="block text-[12px] text-muted">As an automatic snapshot, so you can undo this restore.</span>
					</span>
				</label>

				<div className="mt-5 flex justify-end gap-2">
					<button type="button" onClick={onClose} className="rounded-lg px-3 py-1.5 text-sm text-muted hover:text-fg">
						Cancel
					</button>
					<button type="submit" className="inline-flex h-9 items-center rounded-lg bg-accent px-3.5 text-sm font-semibold text-ink hover:brightness-110">
						Restore
					</button>
				</div>
			</form>
		</div>,
		document.body,
	);
}
