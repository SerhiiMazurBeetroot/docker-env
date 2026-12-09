"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { crashKey, crashText, dismissCrash, newCrashes, readCrashNotify } from "../../lib/crash";
import { useSnapshot } from "../snapshot/SnapshotProvider";

function since(at, now = Date.now()) {
	const minutes = Math.round((now - Date.parse(at)) / 60000);
	if (!Number.isFinite(minutes)) return "";
	if (minutes < 1) return "just now";
	if (minutes < 60) return `${minutes} min ago`;
	const hours = Math.round(minutes / 60);
	return hours < 24 ? `${hours} h ago` : new Date(at).toLocaleString();
}

/*
 * The alert on a site's card and page: what crashed, a Logs button and Dismiss.
 * `banner` is the bigger site page version.
 */
export default function CrashAlert({ project, onLogs, banner = false }) {
	const [dismissing, setDismissing] = useState(false);
	const crash = project?.crash;
	if (!crash) return null;

	async function dismiss() {
		setDismissing(true);
		try {
			await dismissCrash(project.domain);
		} finally {
			setDismissing(false);
		}
	}

	const note = crash.running ? "Running again." : crash.oom ? "Give it more memory or find the leak." : "Its log shows why.";
	return (
		<div
			role="alert"
			className={`relative flex flex-wrap items-center gap-x-3 gap-y-1.5 border border-danger/40 bg-danger/10 text-danger ${
				banner ? "rounded-2xl px-4 py-3" : "rounded-lg px-2.5 py-1.5 text-[12px]"
			}`}
		>
			<div className="min-w-0 flex-1">
				<p className={`m-0 font-semibold ${banner ? "text-sm" : ""}`}>
					{crashText(crash)}
					<span className="font-normal text-danger/80"> · {since(crash.at)}</span>
				</p>
				{banner ? <p className="m-0 mt-0.5 text-[12px] text-fg/70">{note}</p> : null}
			</div>
			<div className="flex shrink-0 items-center gap-1.5">
				{onLogs ? (
					<button
						type="button"
						onClick={() => onLogs(crash.container, crash.service)}
						className="rounded-md border border-danger/40 px-2 py-0.5 font-semibold hover:bg-danger/15"
					>
						Logs
					</button>
				) : null}
				<button
					type="button"
					disabled={dismissing}
					onClick={dismiss}
					className="rounded-md px-2 py-0.5 font-semibold text-danger/80 hover:bg-danger/15 hover:text-danger disabled:opacity-50"
				>
					Dismiss
				</button>
			</div>
		</div>
	);
}

/*
 * Announces a crash once, on whatever page is open: a toast, and a browser notification
 * when that is turned on in Settings → Alerts. Crashes already there when the page
 * loads are only on the cards, not announced again.
 */
export function CrashToasts() {
	const { projects } = useSnapshot();
	const router = useRouter();
	const seen = useRef(null);
	const [toasts, setToasts] = useState([]);

	useEffect(() => {
		if (!projects) return;
		if (!seen.current) {
			seen.current = new Set(projects.filter((item) => item.crash).map((item) => crashKey(item.domain, item.crash)));
			return;
		}
		const fresh = newCrashes(projects, seen.current);
		if (!fresh.length) return;
		for (const project of fresh) {
			const key = crashKey(project.domain, project.crash);
			seen.current.add(key);
			const text = crashText(project.crash);
			if (readCrashNotify() && typeof Notification !== "undefined" && Notification.permission === "granted") {
				try {
					const notice = new Notification(`${project.domain} crashed`, { body: text, tag: key });
					notice.onclick = () => {
						window.focus();
						router.push(`/?site=${encodeURIComponent(project.domain)}`);
					};
				} catch {
					// the toast still shows
				}
			}
		}
		setToasts((current) =>
			[
				...current,
				...fresh.map((project) => ({
					key: crashKey(project.domain, project.crash),
					domain: project.domain,
					text: crashText(project.crash),
				})),
			].slice(-3),
		);
	}, [projects, router]);

	useEffect(() => {
		if (!toasts.length) return undefined;
		const timer = setTimeout(() => setToasts((current) => current.slice(1)), 12000);
		return () => clearTimeout(timer);
	}, [toasts]);

	if (!toasts.length) return null;
	return (
		<div className="pointer-events-none fixed bottom-4 right-4 z-[60] grid w-[min(22rem,calc(100vw-2rem))] gap-2" aria-live="assertive">
			{toasts.map((toast) => (
				<div
					key={toast.key}
					role="alert"
					className="pointer-events-auto rounded-xl border border-danger/50 bg-panel px-4 py-3 shadow-[0_8px_30px_-6px_rgb(var(--danger)/0.5)]"
				>
					<div className="flex items-start gap-3">
						<span className="led mt-1.5 h-2 w-2 shrink-0 bg-danger" aria-hidden />
						<div className="min-w-0 flex-1">
							<p className="m-0 text-sm font-semibold text-fg">{toast.domain} crashed</p>
							<p className="m-0 mt-0.5 truncate font-mono text-[12px] text-muted">{toast.text}</p>
							<Link
								href={`/?site=${encodeURIComponent(toast.domain)}`}
								className="mt-1.5 inline-block text-[12px] font-semibold text-accent hover:underline"
							>
								Open site page →
							</Link>
						</div>
						<button
							type="button"
							aria-label="Close"
							onClick={() => setToasts((current) => current.filter((item) => item.key !== toast.key))}
							className="-mr-1 rounded-md px-1.5 text-muted hover:text-fg"
						>
							×
						</button>
					</div>
				</div>
			))}
		</div>
	);
}
