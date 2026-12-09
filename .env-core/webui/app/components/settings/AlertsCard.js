"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { readCrashNotify, writeCrashNotify } from "../../lib/crash";
import { createStoredValue } from "../../lib/storedValue";
import { useSnapshot } from "../snapshot/SnapshotProvider";

const notifySetting = createStoredValue({ read: readCrashNotify, write: writeCrashNotify, fallback: false });

// The browser's notification permission ("granted", "denied", "default"), or "unsupported".
const browserPermission = () => (typeof Notification === "undefined" ? "unsupported" : Notification.permission);
const noSubscribe = () => () => {};

// Browser notifications for crash alerts. Kept in this browser (localStorage), since
// the permission is the browser's too.
export default function AlertsCard() {
	const { projects } = useSnapshot();
	const on = notifySetting.use();
	// The permission changes when the user answers the browser's question (toggle below,
	// kept in `answer`) or in the browser's site settings, seen the next time the page opens.
	const current = useSyncExternalStore(noSubscribe, browserPermission, () => "default");
	const [answer, setAnswer] = useState("");
	const permission = answer || current;
	const crashed = (projects || []).filter((item) => item.crash);
	const supported = permission !== "unsupported";

	async function toggle(next) {
		if (next && Notification.permission !== "granted") {
			const result = await Notification.requestPermission();
			setAnswer(result);
			if (result !== "granted") return;
		}
		notifySetting.set(next);
	}

	const active = on && permission === "granted";
	let status = "Off. A crash shows on the site's card and as a message in the corner of the open page.";
	if (!supported) status = "This browser can't show notifications. Crashes still show on the cards and as a message.";
	else if (permission === "denied")
		status = "The browser blocks notifications for this page. Allow them in the site settings of your browser.";
	else if (active) status = "On. You also get a notification from the browser, while a Web UI tab is open.";

	return (
		<section className="overflow-hidden rounded-2xl border border-line bg-panel/90">
			<div className="border-b border-line px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-muted">Crash alerts</div>
			<div className="flex min-h-[3.25rem] items-start justify-between gap-3 border-b border-line px-4 py-3.5 text-sm font-medium">
				<span className="min-w-0 flex-1">
					Browser notifications
					<span className="mt-0.5 block text-xs font-normal leading-5 text-muted">
						When a site&apos;s container stops on its own (an error exit or out of memory), not when you stop, restart or rebuild it.{" "}
						<Link href="/docs/web-ui#crash-alerts" className="text-accent underline underline-offset-2 hover:opacity-90">
							How it works
						</Link>
					</span>
				</span>
				<button
					type="button"
					role="switch"
					aria-checked={active}
					aria-label="Browser notifications for crashes"
					disabled={!supported || permission === "denied"}
					onClick={() => toggle(!active)}
					className={`relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition disabled:opacity-60 ${active ? "bg-accent" : "bg-fg/15"}`}
				>
					<span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-[left] ${active ? "left-4" : "left-0.5"}`} />
				</button>
			</div>
			<div className="space-y-3 px-4 py-4">
				<p className="m-0 text-sm text-fg">{status}</p>
				{crashed.length ? (
					<div className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2.5 text-sm">
						<p className="m-0 font-semibold text-danger">
							{crashed.length === 1 ? "1 site has a crash alert" : `${crashed.length} sites have a crash alert`}
						</p>
						<ul className="m-0 mt-1.5 grid gap-1 p-0">
							{crashed.map((item) => (
								<li key={item.domain} className="text-xs">
									<Link href={`/?site=${encodeURIComponent(item.domain)}`} className="font-semibold text-fg hover:text-accent">
										{item.domain}
									</Link>
								</li>
							))}
						</ul>
					</div>
				) : null}
				<p className="m-0 text-xs text-muted">
					The Web UI watches for crashes while it runs, whether or not a page is open. An alert goes away when you dismiss it, stop or
					restart the site, or 15 minutes after the container is running again.
				</p>
			</div>
		</section>
	);
}
