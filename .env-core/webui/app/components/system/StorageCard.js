"use client";

import Link from "next/link";
import { useState } from "react";
import Dialog, { BUTTON_CANCEL, BUTTON_DANGER, DialogFooter } from "../ui/Dialog";
import CardButton from "../ui/CardButton";
import Skeleton from "../ui/Skeleton";
import { IconTrash } from "../ui/Icons";
import { Panel, Row } from "../site/pageParts";
import { formatBytes } from "../../lib/format";
import { sitePath } from "../../lib/commands";

function detail(item) {
	const files = `${item.files} file${item.files === 1 ? "" : "s"}`;
	if (item.sites) return `${files} · ${item.sites} site${item.sites === 1 ? "" : "s"}`;
	return files;
}

// One choice in the Clear backups dialog: what it removes, how much, and its button.
function ClearChoice({ title, text, usage, label, onClick }) {
	const empty = !usage?.files;
	return (
		<div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-line bg-raised/40 px-3.5 py-3">
			<div className="min-w-0 flex-[1_1_14rem]">
				<p className="m-0 text-[13px] font-semibold">{title}</p>
				<p className="m-0 mt-0.5 text-[12px] text-muted">{text}</p>
				<p className="m-0 mt-1 font-mono text-[12px]">
					{empty
						? "nothing to clear"
						: `${formatBytes(usage.bytes) || "0 B"} · ${usage.files} file${usage.files === 1 ? "" : "s"} · ${usage.sites} site${usage.sites === 1 ? "" : "s"}`}
				</p>
			</div>
			<button type="button" disabled={empty} onClick={onClick} className={`${BUTTON_DANGER} disabled:pointer-events-none disabled:opacity-40`}>
				{label}
			</button>
		</div>
	);
}

// Clear backups: the backups of deleted sites, or all of them. Cancel has focus, so Enter
// right away deletes nothing. Nothing here can be undone, and the dialog says so.
function ClearBackupsDialog({ item, onClose, onClear }) {
	const deleted = item.deleted || { bytes: 0, files: 0, sites: 0 };
	return (
		<Dialog open onClose={onClose} title="Clear backups?" size="md">
			<p className="m-0 text-[13px] text-fg/90">
				These are the database copies docker-env keeps in <code className="font-mono text-chip">.env-core/data/backups</code>, made
				before a site is deleted. Clearing them cannot be undone.
			</p>
			<div className="mt-4 grid gap-2.5">
				<ClearChoice
					title="Backups of deleted sites"
					text="Sites that are no longer in your site list. Your current sites keep theirs."
					usage={deleted}
					label="Clear these"
					onClick={() => onClear("deleted")}
				/>
				<ClearChoice
					title="All backups"
					text="Every site's backups, your current sites too."
					usage={item}
					label="Clear all"
					onClick={() => onClear("all")}
				/>
			</div>
			<DialogFooter>
				<button type="button" autoFocus onClick={onClose} className={BUTTON_CANCEL}>
					Cancel
				</button>
			</DialogFooter>
		</Dialog>
	);
}

/* System page: what docker-env keeps on disk (backups, snapshots, exports, Nginx logs). */
export default function StorageCard({ storage, loading, error, onClearLogs, clearing, onClearBackups, clearingBackups }) {
	const [asking, setAsking] = useState(false);
	const total = storage?.ok ? storage.items.reduce((sum, item) => sum + (item.bytes || 0), 0) : 0;

	return (
		<Panel
			title="docker-env storage"
			action={storage?.ok ? <span className="font-mono text-[11px] text-muted">.env-core/data · {formatBytes(storage.data) || "0 B"}</span> : null}
		>
			{loading ? (
				<div className="grid gap-2 p-4">
					{[0, 1, 2, 3].map((index) => (
						<Skeleton key={index} className="h-9 rounded-lg" />
					))}
				</div>
			) : error || !storage?.ok ? (
				<p className="m-0 p-4 text-[13px] text-danger">{error || "Could not read the storage folders."}</p>
			) : (
				<dl className="m-0">
					{storage.items.map((item, index) => (
						<Row
							key={item.id}
							label={item.label}
							last={index === storage.items.length - 1}
							note={
								item.files ? (
									<>
										{detail(item)}
										{item.largest ? (
											<>
												{" · largest "}
												<Link href={sitePath(item.largest.domain, item.tab)} className="text-accent hover:underline">
													{item.largest.domain}
												</Link>
											</>
										) : null}
									</>
								) : (
									"empty"
								)
							}
							action={
								item.id === "logs" ? (
									<CardButton label="Clear…" icon={<IconTrash className="h-3.5 w-3.5" />} disabled={clearing || !item.bytes} loading={clearing} onClick={onClearLogs} />
								) : item.id === "backups" && onClearBackups ? (
									<CardButton
										label="Clear…"
										icon={<IconTrash className="h-3.5 w-3.5" />}
										disabled={clearingBackups || !item.files}
										loading={clearingBackups}
										onClick={() => setAsking(true)}
									/>
								) : null
							}
						>
							<span className="flex items-center gap-3">
								<span className="w-16 shrink-0 font-mono text-[13px] tabular-nums">{formatBytes(item.bytes) || "0 B"}</span>
								{/* Its share of what docker-env keeps, so the big one stands out. */}
								<span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-raised" aria-hidden="true">
									<span className="block h-full rounded-full bg-accent/60" style={{ width: `${total ? Math.max(2, (item.bytes / total) * 100) : 0}%` }} />
								</span>
							</span>
						</Row>
					))}
				</dl>
			)}
			{asking && storage?.ok ? (
				<ClearBackupsDialog
					item={storage.items.find((item) => item.id === "backups") || {}}
					onClose={() => setAsking(false)}
					onClear={(scope) => {
						setAsking(false);
						onClearBackups(scope);
					}}
				/>
			) : null}
		</Panel>
	);
}
