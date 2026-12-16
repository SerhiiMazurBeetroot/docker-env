"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { daysAgo, noticeState } from "../../lib/envUpdate";
import { useSnapshot } from "../snapshot/SnapshotProvider";
import DevBadge from "../ui/DevBadge";
import { useEnvUpdate } from "./useEnvUpdate";

/*
 * Version chip and megaphone in the sidebar (top bar on phones). The panel shows the
 * docker-env update (it leads to Settings → Updates), the latest release, and a link to
 * all releases. In development mode it also counts what the Updates page found to bump
 * in the repo (developers only: users get those with the next docker-env update).
 * A dot on the button means something is new.
 */
export default function ReleaseNotice({ compact = false }) {
	const { data } = useEnvUpdate();
	const { features } = useSnapshot();
	const imageUpdates = useImageUpdates(Boolean(features?.updates));
	const [open, setOpen] = useState(false);
	const root = useRef(null);
	const notice = noticeState(data);
	const fresh = notice.available || notice.releaseIsNew || imageUpdates > 0;

	useEffect(() => {
		if (!open) return undefined;
		const onDown = (event) => {
			if (root.current && !root.current.contains(event.target)) setOpen(false);
		};
		const onKey = (event) => {
			if (event.key === "Escape") setOpen(false);
		};
		document.addEventListener("mousedown", onDown);
		document.addEventListener("keydown", onKey);
		return () => {
			document.removeEventListener("mousedown", onDown);
			document.removeEventListener("keydown", onKey);
		};
	}, [open]);

	const label = fresh ? "What's new: updates available" : "What's new";

	return (
		<div ref={root} className="relative">
			<button
				type="button"
				onClick={() => setOpen((value) => !value)}
				aria-expanded={open}
				aria-haspopup="dialog"
				aria-label={label}
				title={label}
				className={`flex items-center gap-2 rounded-lg text-muted outline-none transition hover:text-fg focus-visible:ring-2 focus-visible:ring-accent/50 ${
					compact ? "p-1" : "w-full justify-between px-2.5 py-1.5 hover:bg-fg/5 narrow:justify-center narrow:px-0"
				}`}
			>
				{compact ? null : (
					<span className="rounded-md bg-fg/[0.07] px-1.5 py-0.5 font-mono text-[11px] text-fg/80 narrow:hidden">
						{notice.current ? `v${notice.current}` : "docker-env"}
					</span>
				)}
				<span className="relative">
					<IconMegaphone className="h-[18px] w-[18px]" />
					{fresh ? (
						<span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-accent ring-2 ring-ink" aria-hidden />
					) : null}
				</span>
			</button>

			{open ? (
				<div
					role="dialog"
					aria-label="What's new"
					className={`absolute z-50 w-80 overflow-hidden rounded-2xl border border-line bg-panel shadow-card ${
						compact ? "right-0 top-[calc(100%+0.5rem)]" : "bottom-[calc(100%+0.5rem)] left-0"
					}`}
				>
					{!notice.ready ? (
						<p className="m-0 px-4 py-4 text-sm text-muted">Checking for updates…</p>
					) : (
						<>
							{notice.available ? (
								<Row
									href="/settings/updates"
									onClick={() => setOpen(false)}
									icon={<IconArrowUp className="h-4 w-4" />}
									tone="accent"
									title={notice.behind === 1 ? "1 update available" : `${notice.behind} updates available`}
									text={notice.summary || "New changes on master"}
									chevron
								/>
							) : null}
							{imageUpdates > 0 ? (
								<Row
									href="/updates"
									onClick={() => setOpen(false)}
									icon={<IconLayers className="h-4 w-4" />}
									tone="warn"
									title={
										<span className="inline-flex items-center gap-2">
											{imageUpdates === 1 ? "1 pinned version to bump" : `${imageUpdates} pinned versions to bump`}
											<DevBadge />
										</span>
									}
									text="Images and packages pinned in the repo. Users get them with the next docker-env update."
									chevron
								/>
							) : null}
							{notice.release ? (
								<Row
									href={notice.release.url}
									external
									icon={<IconTag className="h-4 w-4" />}
									tone={notice.releaseIsNew ? "ok" : "muted"}
									title={
										<span className="inline-flex items-center gap-2">
											<span className="font-mono">v{notice.release.tag}</span>
											<span
												className={`rounded border px-1.5 py-px font-mono text-[10px] font-semibold uppercase tracking-wider ${
													notice.releaseIsNew ? "border-ok/40 bg-ok/10 text-ok" : "border-line text-muted"
												}`}
											>
												{notice.releaseIsNew ? "New" : "Latest"}
											</span>
										</span>
									}
									text={notice.release.summary}
									aside={daysAgo(notice.release.date)}
								/>
							) : null}
							{!notice.available && !notice.release ? (
								<p className="m-0 border-b border-line px-4 py-3.5 text-sm text-muted">
									{data?.error || "docker-env is up to date."}
								</p>
							) : null}
							{notice.releasesUrl ? (
								<a
									href={notice.releasesUrl}
									target="_blank"
									rel="noreferrer"
									className="flex items-center gap-3 px-4 py-3 text-sm text-fg no-underline hover:bg-fg/5"
								>
									<IconGitHub className="h-4 w-4 text-muted" />
									All releases
									<span className="ml-auto inline-flex items-center gap-1.5 font-mono text-[11px] text-muted">
										{notice.current ? `v${notice.current}` : ""}
										<IconExternal className="h-3.5 w-3.5" />
									</span>
								</a>
							) : null}
						</>
					)}
				</div>
			) : null}
		</div>
	);
}

const TONES = {
	accent: "bg-accent/15 text-accent",
	ok: "bg-ok/15 text-ok",
	warn: "bg-warn/15 text-warn",
	muted: "bg-fg/[0.07] text-muted",
};

function Row({ href, external = false, onClick, icon, tone, title, text, aside, chevron = false }) {
	const body = (
		<>
			<span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${TONES[tone]}`}>{icon}</span>
			<span className="min-w-0 flex-1">
				<span className="flex items-center gap-2 text-sm font-semibold text-fg">
					<span className="min-w-0 flex-1 truncate">{title}</span>
					{aside ? <span className="shrink-0 text-[11px] font-normal text-muted">{aside}</span> : null}
				</span>
				{text ? <span className="mt-0.5 line-clamp-2 block text-xs leading-5 text-muted">{text}</span> : null}
			</span>
			{chevron ? <IconChevron className="mt-2 h-4 w-4 shrink-0 text-muted" /> : null}
		</>
	);
	const className = "flex items-start gap-3 border-b border-line px-4 py-3.5 no-underline hover:bg-fg/5";
	if (external) {
		return (
			<a href={href} target="_blank" rel="noreferrer" className={className}>
				{body}
			</a>
		);
	}
	return (
		<Link href={href} onClick={onClick} className={className}>
			{body}
		</Link>
	);
}

// Developer mode only: how many rows of the Updates page need attention.
function useImageUpdates(enabled) {
	const [count, setCount] = useState(0);
	useEffect(() => {
		if (!enabled) return undefined;
		let cancelled = false;
		fetch("/api/updates", { cache: "no-store" })
			.then((response) => response.json())
			.then((body) => {
				if (!cancelled) setCount(Number(body?.data?.summary?.attention) || 0);
			})
			.catch(() => {});
		return () => {
			cancelled = true;
		};
	}, [enabled]);
	return enabled ? count : 0;
}

function IconMegaphone({ className }) {
	return (
		<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" className={className} aria-hidden="true">
			<path d="M3 10v4a1 1 0 0 0 1 1h3l6 4V5L7 9H4a1 1 0 0 0-1 1z" />
			<path d="M17 8.5a5 5 0 0 1 0 7M7 15l1 5h2.5" strokeLinecap="round" />
		</svg>
	);
}

function IconArrowUp({ className }) {
	return (
		<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
			<path d="M12 19V5M5 12l7-7 7 7" />
		</svg>
	);
}

function IconTag({ className }) {
	return (
		<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" className={className} aria-hidden="true">
			<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z" />
			<circle cx="7.5" cy="7.5" r="1.5" />
		</svg>
	);
}

function IconLayers({ className }) {
	return (
		<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" className={className} aria-hidden="true">
			<path d="M12 3 3 8l9 5 9-5zM3 13l9 5 9-5" />
		</svg>
	);
}

function IconChevron({ className }) {
	return (
		<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
			<path d="m9 6 6 6-6 6" />
		</svg>
	);
}

function IconExternal({ className }) {
	return (
		<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
			<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
		</svg>
	);
}

function IconGitHub({ className }) {
	return (
		<svg viewBox="0 0 16 16" fill="currentColor" className={className} aria-hidden="true">
			<path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8z" />
		</svg>
	);
}
