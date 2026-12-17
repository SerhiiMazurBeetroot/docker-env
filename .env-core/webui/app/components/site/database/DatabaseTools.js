"use client";

import { useEffect, useRef, useState } from "react";
import { addActivity, failureReason, mergeServerTasks, needsServerSync, shortFolder, updateActivity } from "../../../lib/database";
import { IconDatabase, IconWarn, Spinner } from "../../ui/Icons";
import { dumpFitsDatabase, dumpTypesFor } from "../../../lib/dumps";
import { formatBytes } from "../../../lib/format";
import { useDatabaseInfo, databaseLabel } from "./useDatabaseInfo";
import { BackupsTab } from "./BackupsTab";
import { ReplaceTab } from "./ReplaceTab";
import { TaskBar, ActivityTab } from "./ActivityTab";
import { TabButton, StatusPill } from "./parts";

// Long or risky tasks open the Activity tab so their output is in view while they run.
const WATCHED = new Set(["import", "replace"]);

/*
 * Database tools for one site (site page → Database tab), in three sections:
 *   Backups           back up now, upload a .sql or .sql.gz (or a .dump for PostgreSQL), and the saved copies
 *   Search & replace  one find/replace pass over the database
 *   Activity          every task run here, with its time and full output
 * The history (`activity`) lives in the dashboard per site, so it survives leaving the page.
 * The status bar shows the latest task in one line; "View log" opens it in Activity.
 */
export default function DatabaseTools(props) {
	// key: fresh state for each site.
	return <DatabasePanel key={props.domain} {...props} />;
}

function DatabasePanel({ domain, onRun, log = "", activity = [], onActivity }) {
	const { info, error, load, base } = useDatabaseInfo(domain);
	const [tab, setTab] = useState("backups");
	const [confirm, setConfirm] = useState(null);
	const [openedAt] = useState(() => Date.now());
	const [dismissed, setDismissed] = useState(0);
	const [focusId, setFocusId] = useState(0);
	const fileInput = useRef(null);

	useEffect(() => {
		if (!confirm) return undefined;
		function onKey(event) {
			if (event.key === "Escape") setConfirm(null);
		}
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [confirm]);

	// History changes always name this domain: the page may be left before a task ends.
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
		<section className="overflow-hidden rounded-2xl border border-line bg-panel/90" aria-label="Database tools">
				<header className="flex items-center gap-3 px-5 pb-3 pt-4">
					<span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">
						<IconDatabase className="h-4 w-4" />
					</span>
					<p className="m-0 min-w-0 flex-1 truncate text-sm">
						{info?.dbType ? (
							<>
								<span className="font-semibold text-fg">{databaseLabel(info.dbType)}</span>
								{info.dbName ? <span className="font-mono text-[12px] text-muted"> · {info.dbName}</span> : null}
							</>
						) : (
							<span className="text-muted">Database</span>
						)}
					</p>
					{info?.dbType ? <StatusPill running={info.running} /> : null}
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

				<div className="px-5 py-4">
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
								The site is stopped. Start it to back up, restore or search &amp; replace. You can still upload, download and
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
						Files are kept in <span className="font-mono">{shortFolder(info.dir)}</span>. Only the newest 5 backups
						{info.schedule?.enabled ? ` and ${info.schedule.keep} scheduled copies` : ""} are kept; uploads and other files are never removed.
					</footer>
				) : null}
		</section>
	);
}
