"use client";

import { useEffect, useRef, useState } from "react";
import { formatDuration } from "../../../lib/database";
import { IconCheck, IconChevron, IconClose, IconWarn, Spinner } from "../../ui/Icons";
import { TASKS, useNow } from "./tasks";

export function TaskBar({ entry, onDismiss, onViewLog }) {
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

export function ActivityTab({ activity, liveLog, focusId, running, onClear }) {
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
