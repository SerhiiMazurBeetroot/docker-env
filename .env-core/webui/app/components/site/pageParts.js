"use client";

import Link from "next/link";
import { IconChevron } from "../ui/Icons";

// Pieces the site page's header, Overview and sidebar share.

export const LED = {
	running: "led-on bg-ok",
	waiting: "bg-warn animate-pulsedot",
	deleting: "bg-danger animate-pulsedot",
	building: "bg-warn animate-pulsedot",
	restarting: "bg-warn animate-pulsedot",
	unhealthy: "bg-danger",
	crashed: "bg-danger",
	stopped: "bg-muted/60",
};

export function BackLink() {
	return (
		<Link href="/" className="inline-flex w-fit items-center gap-1 text-sm text-muted no-underline hover:text-fg">
			<IconChevron className="h-3.5 w-3.5 rotate-90" /> Sites
		</Link>
	);
}

export function Panel({ title, hint = "", action = null, children }) {
	return (
		<section className="overflow-hidden rounded-2xl border border-line bg-panel/90 h-fit">
			<div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
				<div className="min-w-0">
					<h3 className="m-0 text-[11px] font-semibold uppercase tracking-wider text-muted">{title}</h3>
					{hint ? <p className="m-0 mt-0.5 text-xs text-muted">{hint}</p> : null}
				</div>
				{action}
			</div>
			{children}
		</section>
	);
}

// A label, its value (with an optional note under it) and an action at the end of the row.
// It wraps by the panel's width, not the window's: a panel in a narrow column (the site page
// at tablet width, a phone) puts the value, then the action, on lines of their own. Baseline
// alignment keeps the label beside the first line of a value that wraps.
export function Row({ label, note = "", warn = false, action = null, last = false, children }) {
	return (
		<div className={`flex flex-wrap items-baseline gap-x-4 gap-y-1.5 px-4 py-3 text-sm ${last ? "" : "border-b border-line"}`}>
			<dt className="w-[7.5rem] shrink-0 text-muted">{label}</dt>
			<dd className="m-0 min-w-0 flex-[1_1_12rem]">
				{children}
				{note ? <p className={`m-0 mt-1 text-xs ${warn ? "text-warn" : "text-muted"}`}>{note}</p> : null}
			</dd>
			{action ? <div className="ml-auto flex items-center gap-2">{action}</div> : null}
		</div>
	);
}
