"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
	addActivity,
	failureReason,
	formatBytes,
	formatDuration,
	mergeServerTasks,
	needsServerSync,
	shortFolder,
	timeAgo,
	updateActivity,
} from "../../lib/database";
import { IconCheck, IconChevron, IconClose, IconDatabase, IconDownload, IconTrash, IconUpload, IconWarn, Spinner } from "../ui/Icons";
import useScrollLock from "../ui/useScrollLock";
import { dumpFitsDatabase, dumpTypesFor } from "../../lib/dumps";

// Names for each task: in the status bar while running / done / failed, and as an Activity title.
const TASKS = {
	backup: { title: "Backup", running: "Backing up the database…", ok: "Backup saved", failed: "Backup failed" },
	import: { title: "Restore", running: "Restoring", ok: "Restore finished", failed: "Restore failed" },
	replace: { title: "Search & replace", running: "Running search & replace…", ok: "Search & replace finished", failed: "Search & replace failed" },
	upload: { title: "Upload", running: "Uploading", ok: "Upload finished", failed: "Upload failed" },
	delete: { title: "Delete", running: "Deleting", ok: "Deleted", failed: "Delete failed" },
};

// Long or risky tasks open the Activity tab so their output is in view while they run.
const WATCHED = new Set(["import", "replace"]);

// Re-renders every second while `active`, for "running for 12 s".
function useNow(active) {
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		if (!active) return undefined;
		const timer = window.setInterval(() => setNow(Date.now()), 1000);
		return () => window.clearInterval(timer);
	}, [active]);
	return now;
}

// Database info and saved copies for one site. load() reads them again after a task.
export function useDatabaseInfo(domain) {
	const [info, setInfo] = useState(null);
	const [error, setError] = useState("");
	const [reloads, setReloads] = useState(0);
	const load = useCallback(() => setReloads((count) => count + 1), []);
	const base = domain ? `/api/projects/${encodeURIComponent(domain)}/database` : "";

	useEffect(() => {
		if (!base) return undefined;
		let cancelled = false;
		fetch(base, { cache: "no-store" })
			.then((response) => response.json())
			.then((body) => {
				if (cancelled) return;
				if (!body.ok) {
					setError(body.error || "Could not read database info");
					return;
				}
				setError("");
				setInfo(body);
			})
			.catch((err) => {
				if (!cancelled) setError(err.message || "Could not read database info");
			});
		return () => {
			cancelled = true;
		};
	}, [base, reloads]);

	return { info, error, load, base };
}

export function databaseLabel(type) {
	return type === "POSTGRES" ? "PostgreSQL" : "MySQL / MariaDB";
}

/*
 * Database tools for one site, in three tabs:
 *   Backups           back up now, upload a .sql or .sql.gz (or a .dump for PostgreSQL), and the saved copies
 *   Search & replace  one find/replace pass over the database
 *   Activity          every task run here, with its time and full output
 * The history (`activity`) lives in the dashboard per site, so it survives closing the modal.
 * The status bar shows the latest task in one line; "View log" opens it in Activity.
 */
export default function DatabaseModal({ domain, onClose, onRun, log = "", activity = [], onActivity }) {
	useScrollLock(!!domain);
	if (!domain || typeof document === "undefined") return null;
	// key: fresh state for each site.
	return createPortal(
		<DatabaseDialog key={domain} domain={domain} onClose={onClose} onRun={onRun} log={log} activity={activity} onActivity={onActivity} />,
		document.body,
	);
}

function DatabaseDialog({ domain, onClose, onRun, log, activity, onActivity }) {
	const { info, error, load, base } = useDatabaseInfo(domain);
	const [tab, setTab] = useState("backups");
	const [confirm, setConfirm] = useState(null);
	const [openedAt] = useState(() => Date.now());
	const [dismissed, setDismissed] = useState(0);
	const [focusId, setFocusId] = useState(0);
	const fileInput = useRef(null);

	useEffect(() => {
		function onKey(event) {
			if (event.key !== "Escape") return;
			if (confirm) setConfirm(null);
			else onClose?.();
		}
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [confirm, onClose]);

	// History changes always name this domain: the modal may be closed when a task ends.
	const record = (entry) => onActivity?.(domain, (list) => addActivity(list, entry));
	const patch = (id, change) => onActivity?.(domain, (list) => updateActivity(list, id, change));

	const runningEntry = activity.find((entry) => entry.state === "running");

	// Entries cut off by a page reload: ask the server once when the modal opens, then every
	// 1.5 s while a picked-up task still runs. onActivity is a new function on every dashboard
	// render, so it is read through a ref; depending on it would refetch after every merge.
	const activityChange = useRef(onActivity);
	useEffect(() => {
		activityChange.current = onActivity;
	});
	const needsSync = needsServerSync(activity);
	const resumedRunning = activity.some((entry) => entry.state === "running" && entry.resumed);
	useEffect(() => {
		if (!needsSync || !base) return undefined;
		let cancelled = false;
		async function sync() {
			try {
				const response = await fetch(`${base}/tasks`, { cache: "no-store" });
				const body = await response.json();
				if (cancelled || !body.ok) return;
				activityChange.current?.(domain, (list) => mergeServerTasks(list, body.tasks));
				if (!body.tasks.some((task) => task.state === "running")) load();
			} catch {
				// Try again on the next tick.
			}
		}
		sync();
		const timer = resumedRunning ? window.setInterval(sync, 1500) : 0;
		return () => {
			cancelled = true;
			window.clearInterval(timer);
		};
	}, [needsSync, resumedRunning, base, domain, load]);
	const latest = activity[0];
	// The bar shows a running task, or one that ended since this modal opened.
	const barEntry =
		latest && latest.id !== dismissed && (latest.state === "running" || latest.started >= openedAt) ? latest : null;
	const busy = !!runningEntry || !!info?.busy;
	const stopped = !!info && !info.running;

	function switchTab(next) {
		setTab(next);
		setConfirm(null);
		if (barEntry && barEntry.state !== "running") setDismissed(barEntry.id);
	}

	function viewLog(id) {
		setFocusId(id);
		setTab("activity");
	}

	async function run(kind, body, subject = "") {
		setConfirm(null);
		const id = Date.now();
		record({ id, kind, subject, state: "running", started: id });
		if (WATCHED.has(kind)) viewLog(id);
		// taskId lets a reloaded page find this task on the server again.
		await onRun?.(kind, domain, { ...body, taskId: id }, ({ ok, log: output }) => {
			patch(id, { state: ok ? "ok" : "failed", ended: Date.now(), log: output, error: ok ? "" : failureReason(output) });
		});
		load();
	}

	async function remove(name) {
		setConfirm(null);
		const id = Date.now();
		record({ id, kind: "delete", subject: name, state: "running", started: id });
		const response = await fetch(`${base}/files/${encodeURIComponent(name)}`, { method: "DELETE" }).catch(() => null);
		const body = response ? await response.json().catch(() => ({})) : {};
		patch(id, {
			state: body.ok ? "ok" : "failed",
			ended: Date.now(),
			error: body.ok ? "" : body.error || "Delete failed",
			log: body.ok ? `Deleted ${name} from ${shortFolder(info?.dir)}.` : body.error || "Delete failed",
		});
		load();
	}

	function upload(file) {
		if (!file) return;
		const id = Date.now();
		if (!dumpFitsDatabase(file.name, info?.dbType)) {
			const message = `Choose a file that ends in ${dumpTypesFor(info?.dbType).label}`;
			record({ id, kind: "upload", subject: file.name, state: "failed", started: id, ended: id, error: message, log: message });
			return;
		}
		const xhr = new XMLHttpRequest();
		xhr.open("POST", `/api/uploads/database/${encodeURIComponent(domain)}?name=${encodeURIComponent(file.name)}`);
		xhr.setRequestHeader("Content-Type", "application/octet-stream");
		xhr.upload.onprogress = (event) => {
			if (event.lengthComputable) patch(id, { percent: Math.round((event.loaded / event.total) * 100) });
		};
		xhr.onload = () => {
			let body = {};
			try {
				body = JSON.parse(xhr.responseText);
			} catch {
				body = {};
			}
			const message = body.ok
				? `Uploaded ${file.name} (${formatBytes(body.size)}) as ${body.name}.`
				: body.error || "Upload failed";
			patch(id, {
				state: body.ok ? "ok" : "failed",
				ended: Date.now(),
				subject: body.name || file.name,
				error: body.ok ? "" : message,
				log: message,
			});
			load();
		};
		xhr.onerror = () => patch(id, { state: "failed", ended: Date.now(), error: "Upload failed", log: "Upload failed: the connection was lost." });
		record({ id, kind: "upload", subject: file.name, state: "running", started: id, percent: 0 });
		xhr.send(file);
	}

	return (
		<div className="fixed inset-0 z-50 flex items-center justify-center p-4">
			<button type="button" className="absolute inset-0 bg-ink/70" aria-label="Close" onClick={onClose} />
			<div
				role="dialog"
				aria-modal="true"
				aria-labelledby="database-modal-title"
				className="relative z-10 flex h-[min(640px,90vh)] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-line bg-panel shadow-card"
			>
				<header className="flex items-start gap-3 px-5 pb-3 pt-4">
					<span className="mt-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">
						<IconDatabase className="h-5 w-5" />
					</span>
					<div className="min-w-0 flex-1">
						<h2 id="database-modal-title" className="m-0 text-lg font-extrabold tracking-tight">
							Database
						</h2>
						<p className="m-0 mt-0.5 truncate text-[13px] text-muted">
							<span className="font-semibold text-fg">{domain}</span>
							{info?.dbType ? (
								<>
									{" · "}
									{databaseLabel(info.dbType)}
									{info.dbName ? (
										<>
											{" "}
											<span className="font-mono text-[12px]">{info.dbName}</span>
										</>
									) : null}
								</>
							) : null}
						</p>
					</div>
					{info?.dbType ? <StatusPill running={info.running} /> : null}
					<button type="button" onClick={onClose} className="rounded-lg p-1.5 text-muted hover:bg-raised hover:text-fg" aria-label="Close">
						<IconClose />
					</button>
				</header>

				{info?.dbType ? (
					<nav className="flex gap-1 border-b border-line px-5" aria-label="Database tasks">
						<TabButton active={tab === "backups"} onClick={() => switchTab("backups")}>
							Backups
							{info.files.length ? <span className="ml-1.5 rounded-full bg-fg/10 px-1.5 text-[11px]">{info.files.length}</span> : null}
						</TabButton>
						<TabButton active={tab === "replace"} onClick={() => switchTab("replace")}>
							Search &amp; replace
						</TabButton>
						<TabButton active={tab === "activity"} onClick={() => switchTab("activity")}>
							Activity
							{runningEntry ? (
								<Spinner className="ml-1.5 h-3 w-3 text-accent" />
							) : activity.length ? (
								<span className="ml-1.5 rounded-full bg-fg/10 px-1.5 text-[11px]">{activity.length}</span>
							) : null}
						</TabButton>
					</nav>
				) : null}

				{barEntry && tab !== "activity" ? (
					<TaskBar entry={barEntry} onDismiss={() => setDismissed(barEntry.id)} onViewLog={() => viewLog(barEntry.id)} />
				) : null}

				<div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
					{error ? <p className="m-0 text-sm text-danger">{error}</p> : null}
					{!info && !error ? (
						<p className="m-0 flex items-center gap-2 text-sm text-muted">
							<Spinner className="h-3.5 w-3.5" /> Reading database…
						</p>
					) : null}
					{info && !info.dbType ? <p className="m-0 text-sm text-muted">{domain} has no database.</p> : null}

					{info?.dbType && stopped && tab !== "activity" ? (
						<p className="m-0 mb-4 flex items-start gap-2 rounded-lg border border-warn/30 bg-warn/10 px-3 py-2 text-[13px] text-warn">
							<IconWarn className="mt-0.5 h-3.5 w-3.5 shrink-0" />
							<span>
								{domain} is stopped. Start it to back up, restore or search &amp; replace. You can still upload, download and
								delete files.
							</span>
						</p>
					) : null}

					{info?.dbType && tab === "backups" ? (
						<BackupsTab
							info={info}
							base={base}
							busy={busy}
							stopped={stopped}
							confirm={confirm}
							setConfirm={setConfirm}
							onBackup={() => run("backup", {})}
							onPickFile={() => fileInput.current?.click()}
							onRestore={(name) => run("import", { file: name }, name)}
							onDelete={remove}
						/>
					) : null}

					{info?.dbType && tab === "replace" ? (
						<ReplaceTab
							dbName={info.dbName}
							disabled={busy || stopped}
							onBackup={() => run("backup", {})}
							onRun={(search, replace) => run("replace", { search, replace }, `${search} → ${replace || "(nothing)"}`)}
						/>
					) : null}

					{info?.dbType && tab === "activity" ? (
						<ActivityTab
							activity={activity}
							liveLog={log}
							focusId={focusId}
							running={!!runningEntry}
							onClear={() => onActivity?.(domain, () => [])}
						/>
					) : null}

					<input
						ref={fileInput}
						type="file"
						accept={dumpTypesFor(info?.dbType).accept}
						className="hidden"
						onChange={(event) => {
							upload(event.target.files?.[0]);
							event.target.value = "";
						}}
					/>
				</div>

				{info?.dbType && tab === "backups" ? (
					<footer className="border-t border-line px-5 py-2.5 text-[11px] text-muted" title={info.dir}>
						Files are kept in <span className="font-mono">{shortFolder(info.dir)}</span>. Only the newest 5 backups are kept; uploads and
						other files are never removed.
					</footer>
				) : null}
			</div>
		</div>
	);
}

function BackupsTab({ info, base, busy, stopped, confirm, setConfirm, onBackup, onPickFile, onRestore, onDelete }) {
	return (
		<div className="grid gap-5">
			<div className="grid gap-2 sm:grid-cols-2">
				<ActionCard
					icon={<IconDatabase className="h-4 w-4" />}
					title="Back up now"
					text="Save a copy of the current database."
					primary
					disabled={busy || stopped}
					onClick={onBackup}
				/>
				<ActionCard
					icon={<IconUpload className="h-4 w-4" />}
					title="Upload a dump"
					text={`Add a ${dumpTypesFor(info.dbType).label} file from your computer, then restore it.`}
					disabled={busy}
					onClick={onPickFile}
				/>
			</div>

			<section>
				<h3 className="mb-2 mt-0 text-[11px] font-bold uppercase tracking-wider text-muted">Saved copies</h3>
				{info.files.length ? (
					<ul className="m-0 grid list-none gap-1.5 p-0">
						{info.files.map((file, index) => (
							<CopyRow
								key={file.name}
								file={file}
								latest={index === 0}
								href={`${base}/files/${encodeURIComponent(file.name)}`}
								dbName={info.dbName}
								confirm={confirm?.name === file.name ? confirm.kind : ""}
								busy={busy}
								stopped={stopped}
								onAsk={(kind) => setConfirm({ kind, name: file.name })}
								onCancel={() => setConfirm(null)}
								onRestore={() => onRestore(file.name)}
								onDelete={() => onDelete(file.name)}
							/>
						))}
					</ul>
				) : (
					<div className="rounded-lg border border-dashed border-line px-4 py-6 text-center text-[13px] text-muted">
						{stopped ? (
							<>No saved copies yet. Start the site and back up, or upload a {dumpTypesFor(info.dbType).label} file.</>
						) : (
							<>
								No saved copies yet. Use <span className="font-semibold text-fg">Back up now</span> or upload a {dumpTypesFor(info.dbType).label} file.
							</>
						)}
					</div>
				)}
			</section>
		</div>
	);
}

function CopyRow({ file, latest, href, dbName, confirm, busy, stopped, onAsk, onCancel, onRestore, onDelete }) {
	const when = new Date(file.mtime);
	const meta = (
		<div className="mt-0.5 text-[11px] text-muted" title={Number.isNaN(when.getTime()) ? "" : when.toLocaleString()}>
			{formatBytes(file.size)} · {timeAgo(file.mtime)}
		</div>
	);

	if (confirm) {
		const restore = confirm === "restore";
		return (
			<li className="rounded-lg border border-danger/40 bg-danger/5 px-3 py-2.5">
				<p className="m-0 text-[13px] leading-snug">
					{restore ? (
						<>
							Replace the current <span className="font-mono font-semibold">{dbName || "site"}</span> database with{" "}
							<span className="font-mono font-semibold">{file.name}</span>?
							<span className="block text-[12px] text-muted">Changes made since this copy are lost unless you back up first.</span>
						</>
					) : (
						<>
							Delete <span className="font-mono font-semibold">{file.name}</span>? The file is removed from disk.
						</>
					)}
				</p>
				<div className="mt-2 flex gap-1.5">
					<button
						type="button"
						autoFocus
						onClick={restore ? onRestore : onDelete}
						className="h-8 rounded-lg bg-danger/90 px-3 text-[12px] font-semibold text-on-danger hover:brightness-110"
					>
						{restore ? "Yes, restore" : "Yes, delete"}
					</button>
					<button type="button" onClick={onCancel} className="h-8 rounded-lg px-3 text-[12px] font-semibold text-muted hover:bg-raised hover:text-fg">
						Cancel
					</button>
				</div>
			</li>
		);
	}

	return (
		<li className="flex items-center gap-3 rounded-lg border border-line bg-raised px-3 py-2">
			<div className="min-w-0 flex-1">
				<div className="flex items-center gap-2">
					<span className="truncate font-mono text-[12px]" title={file.name}>
						{file.name}
					</span>
					{latest ? (
						<span className="shrink-0 rounded bg-ok/15 px-1.5 text-[10px] font-bold uppercase tracking-wide text-ok">Latest</span>
					) : null}
				</div>
				{meta}
			</div>
			<div className="flex shrink-0 items-center gap-1">
				<button
					type="button"
					disabled={busy || stopped}
					onClick={() => onAsk("restore")}
					className="h-7 rounded-lg border border-accent/40 px-2.5 text-[12px] font-semibold text-accent hover:bg-accent/10 disabled:pointer-events-none disabled:opacity-40"
					title={stopped ? "Start the site to restore" : "Replace the site database with this copy"}
				>
					Restore
				</button>
				<a
					href={href}
					download={file.name}
					className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-muted hover:bg-fg/10 hover:text-fg"
					title="Download"
					aria-label={`Download ${file.name}`}
				>
					<IconDownload />
				</a>
				<button
					type="button"
					disabled={busy}
					onClick={() => onAsk("delete")}
					className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-muted hover:bg-danger/10 hover:text-danger disabled:pointer-events-none disabled:opacity-40"
					title="Delete file"
					aria-label={`Delete ${file.name}`}
				>
					<IconTrash />
				</button>
			</div>
		</li>
	);
}

function ReplaceTab({ dbName, disabled, onBackup, onRun }) {
	const [search, setSearch] = useState("");
	const [replace, setReplace] = useState("");
	const [reviewing, setReviewing] = useState(false);

	return (
		<form
			className="grid gap-4"
			onSubmit={(event) => {
				event.preventDefault();
				if (search) setReviewing(true);
			}}
		>
			<p className="m-0 text-[13px] leading-relaxed text-muted">
				Replace a piece of text everywhere in the database. Typical use: after restoring a copy from another server, change its
				address to this site&apos;s address.
			</p>

			<label className="grid gap-1 text-[12px] font-semibold">
				Find
				<input
					value={search}
					onChange={(event) => {
						setSearch(event.target.value);
						setReviewing(false);
					}}
					placeholder="https://example.com"
					maxLength={500}
					className="rounded-lg border border-line bg-raised px-3 py-2 font-mono text-[13px] font-normal"
				/>
			</label>
			<label className="grid gap-1 text-[12px] font-semibold">
				Replace with
				<input
					value={replace}
					onChange={(event) => {
						setReplace(event.target.value);
						setReviewing(false);
					}}
					placeholder="https://dev.blog.local"
					maxLength={500}
					className="rounded-lg border border-line bg-raised px-3 py-2 font-mono text-[13px] font-normal"
				/>
			</label>

			{reviewing ? (
				<div className="rounded-lg border border-danger/40 bg-danger/5 px-3 py-2.5">
					<p className="m-0 break-all text-[13px] leading-snug">
						Every <span className="font-mono font-semibold">{search}</span> becomes{" "}
						<span className="font-mono font-semibold">{replace || "(nothing)"}</span> in{" "}
						<span className="font-mono">{dbName || "the database"}</span>.
						<span className="block text-[12px] text-muted">This cannot be undone.</span>
					</p>
					<div className="mt-2 flex flex-wrap gap-1.5">
						<button
							type="button"
							autoFocus
							disabled={disabled}
							onClick={() => {
								setReviewing(false);
								onRun(search, replace);
							}}
							className="h-8 rounded-lg bg-danger/90 px-3 text-[12px] font-semibold text-on-danger hover:brightness-110 disabled:opacity-40"
						>
							Yes, replace
						</button>
						<button
							type="button"
							onClick={() => setReviewing(false)}
							className="h-8 rounded-lg px-3 text-[12px] font-semibold text-muted hover:bg-raised hover:text-fg"
						>
							Cancel
						</button>
					</div>
				</div>
			) : (
				<div className="flex flex-wrap items-center gap-3">
					<button
						type="submit"
						disabled={disabled || !search}
						className="h-9 rounded-lg bg-accent/90 px-4 text-[13px] font-semibold text-[#04222a] hover:brightness-110 disabled:pointer-events-none disabled:opacity-40"
					>
						Review change
					</button>
					<span className="text-[12px] text-muted">
						Not sure?{" "}
						<button
							type="button"
							disabled={disabled}
							onClick={onBackup}
							className="font-semibold text-accent hover:underline disabled:pointer-events-none disabled:opacity-40"
						>
							Back up first
						</button>
					</span>
				</div>
			)}
		</form>
	);
}

function TaskBar({ entry, onDismiss, onViewLog }) {
	const failed = entry.state === "failed";
	const running = entry.state === "running";
	const now = useNow(running);
	const words = TASKS[entry.kind] || { running: "Working…", ok: "Done", failed: "Failed" };
	const named = entry.subject && (entry.kind === "import" || entry.kind === "upload" || entry.kind === "delete");
	const tone = running
		? "border-accent/30 bg-accent/10 text-accent"
		: failed
			? "border-danger/30 bg-danger/10 text-danger"
			: "border-ok/30 bg-ok/10 text-ok";

	return (
		<div className={`border-b px-5 py-2.5 ${tone}`} role="status" aria-live="polite">
			<div className="flex items-center gap-2 text-[13px] font-semibold">
				{running ? <Spinner className="h-3.5 w-3.5" /> : failed ? <IconWarn /> : <IconCheck className="h-3.5 w-3.5" />}
				<span className="min-w-0 flex-1 truncate">
					{running ? `${words.running}${named ? ` ${entry.subject}…` : ""}` : failed ? words.failed : words.ok}
					{running && entry.percent != null ? ` ${entry.percent}%` : ""}
					{running && entry.percent == null ? <span className="font-normal"> · {formatDuration(now - entry.started)}</span> : null}
					{failed && entry.error ? <span className="font-normal">: {entry.error}</span> : null}
				</span>
				<button type="button" onClick={onViewLog} className="shrink-0 text-[12px] font-semibold underline-offset-2 hover:underline">
					View log
				</button>
				{!running ? (
					<button type="button" onClick={onDismiss} className="shrink-0 rounded p-0.5 opacity-70 hover:opacity-100" aria-label="Dismiss">
						<IconClose className="h-3.5 w-3.5" />
					</button>
				) : null}
			</div>
			{entry.kind === "upload" && running ? (
				<div className="mt-2 h-1 overflow-hidden rounded bg-fg/10">
					<div className="h-full bg-accent transition-all" style={{ width: `${entry.percent || 0}%` }} />
				</div>
			) : null}
		</div>
	);
}

function ActivityTab({ activity, liveLog, focusId, running, onClear }) {
	if (!activity.length) {
		return (
			<div className="rounded-lg border border-dashed border-line px-4 py-8 text-center text-[13px] text-muted">
				Nothing has run yet. Backups, restores, uploads and search &amp; replace show up here with their output.
			</div>
		);
	}
	return (
		<div className="grid gap-2">
			<div className="flex items-center gap-3">
				<p className="m-0 flex-1 text-[12px] text-muted">Recent tasks on this site, newest first. Kept in this browser.</p>
				<button
					type="button"
					disabled={running}
					onClick={onClear}
					title={running ? "Wait for the running task to finish" : "Remove this site's activity history"}
					className="h-7 shrink-0 rounded-lg px-2.5 text-[12px] font-semibold text-muted hover:bg-raised hover:text-fg disabled:pointer-events-none disabled:opacity-40"
				>
					Clear
				</button>
			</div>
			<ul className="m-0 grid list-none gap-2 p-0">
				{activity.map((entry) => (
					<ActivityEntry key={entry.id} entry={entry} liveLog={liveLog} focused={entry.id === focusId} />
				))}
			</ul>
		</div>
	);
}

function ActivityEntry({ entry, liveLog, focused }) {
	const running = entry.state === "running";
	const failed = entry.state === "failed";
	// Running when the page reloaded: the result never reached this browser.
	const interrupted = entry.state === "interrupted";
	// Open from the start when it is running, failed, or was just picked with "View log".
	const [open, setOpen] = useState(running || failed || focused);
	const ref = useRef(null);
	const now = useNow(running);
	const words = TASKS[entry.kind] || { title: entry.kind };
	const started = new Date(entry.started);
	const duration = running ? `running for ${formatDuration(now - entry.started)}` : entry.ended ? formatDuration(entry.ended - entry.started) : "";
	// A task this page started streams into the console log; one picked up after a reload
	// gets its output from the server instead.
	const text = running
		? entry.resumed
			? entry.log || ""
			: liveLog
		: interrupted
			? [entry.log, entry.error].filter(Boolean).join("\n\n")
			: entry.log || "";

	useEffect(() => {
		if (focused) ref.current?.scrollIntoView({ block: "nearest" });
	}, [focused]);

	return (
		<li
			ref={ref}
			className={`overflow-hidden rounded-lg border ${
				running ? "border-accent/40" : failed ? "border-danger/40" : interrupted ? "border-warn/40" : "border-line"
			} ${focused ? "ring-1 ring-accent/50" : ""}`}
		>
			<button
				type="button"
				onClick={() => setOpen((value) => !value)}
				aria-expanded={open}
				className="flex w-full items-center gap-2.5 bg-raised px-3 py-2 text-left hover:bg-fg/5"
			>
				<span className={running ? "text-accent" : failed ? "text-danger" : interrupted ? "text-warn" : "text-ok"}>
					{running ? <Spinner className="h-3.5 w-3.5" /> : failed || interrupted ? <IconWarn /> : <IconCheck className="h-3.5 w-3.5" />}
				</span>
				<span className="min-w-0 flex-1">
					<span className="block truncate text-[13px] font-semibold">
						{words.title}
						{entry.subject ? <span className="ml-1.5 font-mono text-[12px] font-normal text-muted">{entry.subject}</span> : null}
					</span>
					<span className="block text-[11px] text-muted">
						{Number.isNaN(started.getTime()) ? "" : started.toLocaleTimeString()}
						{duration ? ` · ${duration}` : ""}
						{running && entry.percent != null ? ` · ${entry.percent}%` : ""}
						{failed && entry.error ? <span className="text-danger"> · {entry.error}</span> : null}
						{interrupted ? <span className="text-warn"> · result unknown</span> : null}
						{running && entry.resumed ? <span> · picked up after a page reload</span> : null}
					</span>
				</span>
				<span className={`shrink-0 text-muted transition ${open ? "rotate-180" : ""}`}>
					<IconChevron />
				</span>
			</button>
			{open ? <LogView log={text} live={running} /> : null}
		</li>
	);
}

function LogView({ log, live }) {
	const ref = useRef(null);
	useEffect(() => {
		if (live && ref.current) ref.current.scrollTop = ref.current.scrollHeight;
	}, [log, live]);
	return (
		<pre
			ref={ref}
			className="m-0 max-h-64 overflow-auto whitespace-pre-wrap break-words border-t border-line bg-ink/50 p-3 font-mono text-[11px] leading-relaxed text-fg/80"
		>
			{String(log || "").trim() || (live ? "Waiting for output…" : "No output.")}
		</pre>
	);
}

function ActionCard({ icon, title, text, primary = false, disabled, onClick }) {
	return (
		<button
			type="button"
			disabled={disabled}
			onClick={onClick}
			className={`flex items-start gap-3 rounded-xl border p-3 text-left transition disabled:pointer-events-none disabled:opacity-40 ${
				primary ? "border-accent/50 bg-accent/10 hover:bg-accent/15" : "border-line bg-raised hover:border-fg/30"
			}`}
		>
			<span
				className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
					primary ? "bg-accent/90 text-[#04222a]" : "bg-fg/10 text-fg"
				}`}
			>
				{icon}
			</span>
			<span className="min-w-0">
				<span className="block text-[13px] font-bold">{title}</span>
				<span className="block text-[12px] text-muted">{text}</span>
			</span>
		</button>
	);
}

function TabButton({ active, onClick, children }) {
	return (
		<button
			type="button"
			onClick={onClick}
			aria-pressed={active}
			className={`-mb-px inline-flex items-center border-b-2 px-3 py-2 text-[13px] font-semibold transition ${
				active ? "border-accent text-fg" : "border-transparent text-muted hover:text-fg"
			}`}
		>
			{children}
		</button>
	);
}

function StatusPill({ running }) {
	return (
		<span
			className={`mt-1 inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
				running ? "bg-ok/15 text-ok" : "bg-warn/15 text-warn"
			}`}
		>
			<span className={`h-1.5 w-1.5 rounded-full ${running ? "bg-ok" : "bg-warn"}`} />
			{running ? "Running" : "Stopped"}
		</span>
	);
}
