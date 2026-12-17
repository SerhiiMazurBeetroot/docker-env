"use client";

import { IconDatabase, IconDownload, IconTrash, IconUpload } from "../../ui/Icons";
import Link from "next/link";
import { dumpTypesFor, isScheduledDumpName } from "../../../lib/dumps";
import { formatBytes, timeAgo, timeUntil } from "../../../lib/format";
import { settingsHref } from "../../../lib/settingsSections";
import useMinuteClock from "../../ui/useMinuteClock";
import { ActionCard } from "./parts";

export function BackupsTab({ info, base, busy, stopped, confirm, setConfirm, onBackup, onPickFile, onRestore, onDelete }) {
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

			<section className="min-w-0">
				<h3 className="mb-1 mt-0 text-[11px] font-bold uppercase tracking-wider text-muted">Saved copies</h3>
				<ScheduleLine schedule={info.schedule} stopped={stopped} />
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

// One line under "Saved copies": when the schedule backs this site up next.
function ScheduleLine({ schedule, stopped }) {
	const now = useMinuteClock();
	if (!schedule) return null;
	let text;
	if (!schedule.enabled) text = "Scheduled backups are off.";
	else if (stopped) text = `Scheduled backups: every ${schedule.everyHours} h while the site runs.`;
	else if (schedule.nextAt != null && now) text = `Next scheduled backup ${timeUntil(schedule.nextAt, now)} (every ${schedule.everyHours} h).`;
	else text = `Scheduled backups: every ${schedule.everyHours} h.`;
	return (
		<p className="mb-2 mt-0 text-[11px] text-muted">
			{text}{" "}
			<Link href={settingsHref("backups")} className="text-accent underline underline-offset-2 hover:opacity-90">
				Settings
			</Link>
		</p>
	);
}

function CopyRow({ file, latest, href, dbName, confirm, busy, stopped, onAsk, onCancel, onRestore, onDelete }) {
	const when = new Date(file.mtime);
	const meta = (
		<div className="mt-0.5 text-[11px] text-muted" title={Number.isNaN(when.getTime()) ? "" : when.toLocaleString()}>
			{formatBytes(file.size)} · {timeAgo(file.mtime)}
			{isScheduledDumpName(file.name) ? (
				<>
					{" · "}
					<span className="font-semibold text-accent" title="Made by Settings → Scheduled backups; kept apart from the other backups">
						scheduled
					</span>
				</>
			) : null}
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
		<li className="flex min-w-0 items-center gap-3 rounded-lg border border-line bg-raised px-3 py-2">
			<div className="min-w-0 flex-1">
				<div className="flex items-center gap-2">
					<span className="min-w-0 truncate font-mono text-[12px]" title={file.name}>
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
