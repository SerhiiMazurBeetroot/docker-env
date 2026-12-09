"use client";

import Dialog from "../ui/Dialog";
import { IconExternal, IconPlay, Spinner } from "../ui/Icons";

/*
 * Shown when a link of a stopped project is clicked: the host would only answer with a proxy error.
 * Dialog draws it in a portal, so the card's glow/transition styles can't trap the fixed overlay.
 * "Start" only starts the project; opening the tab after an async start would be popup-blocked.
 */
export default function NotRunningModal({ open, project, url, starting = false, onStart, onClose }) {
	const host = String(url || "").replace(/^https?:\/\//, "");

	function openAnyway() {
		window.open(url, "_blank", "noreferrer");
		onClose?.();
	}

	return (
		<Dialog
			open={open}
			onClose={onClose}
			size="sm"
			title={`${project} isn't running`}
			subtitle={
				<>
					<span className="break-all font-mono text-[12px] text-fg">{host}</span> won&apos;t respond until its containers are up.
				</>
			}
		>
			<div className="mt-4 flex flex-wrap items-center gap-2">
				<button
					type="button"
					autoFocus
					disabled={starting}
					onClick={() => {
						onStart?.();
						onClose?.();
					}}
					className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-ok/50 px-3 text-[12px] font-semibold text-ok transition hover:bg-ok/10 disabled:opacity-40"
				>
					{starting ? <Spinner className="h-3.5 w-3.5" /> : <IconPlay />}
					{starting ? "Starting…" : "Start"}
				</button>
				<button
					type="button"
					onClick={openAnyway}
					className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line px-3 text-[12px] font-semibold text-fg transition hover:border-accent/50 hover:text-accent"
				>
					<IconExternal className="h-3 w-3" />
					Open anyway
				</button>
				<button
					type="button"
					onClick={onClose}
					className="ml-auto h-8 rounded-lg px-3 text-[12px] font-semibold text-muted hover:bg-raised hover:text-fg"
				>
					Cancel
				</button>
			</div>
			<p className="m-0 mt-3 text-[11px] text-muted">The link becomes active once the project reports running.</p>
		</Dialog>
	);
}
