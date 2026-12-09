"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { sharedFor } from "../../lib/share";
import { CardButton } from "../dashboard/SiteCard";
import { IconCheck, IconClose, IconCopy, IconExternal, IconGlobe, IconStop } from "../ui/Icons";
import useScrollLock from "../ui/useScrollLock";

const WORDPRESS = new Set(["wordpress", "projects", "bedrock"]);

/*
 * Share links (site page): the header's Share button, its dialog, and the banner with the
 * public link while the site is shared. The tunnel itself runs in the console (onShare).
 */
export function ShareButton({ project, disabled, loading, onShare }) {
	const [open, setOpen] = useState(false);
	if (!onShare || project.share?.url) return null;
	return (
		<>
			<span title={!project.running ? "Start the site to share it" : undefined}>
				<CardButton
					label="Share"
					icon={<IconGlobe />}
					disabled={disabled || !project.running}
					loading={loading}
					onClick={() => setOpen(true)}
				/>
			</span>
			{open ? <ShareDialog project={project} onClose={() => setOpen(false)} onShare={onShare} /> : null}
		</>
	);
}

function useShareEnabled() {
	const [enabled, setEnabled] = useState(null);
	useEffect(() => {
		let cancelled = false;
		fetch("/api/settings/share")
			.then((response) => response.json())
			.then((body) => {
				if (!cancelled) setEnabled(!!body?.enabled);
			})
			.catch(() => {
				if (!cancelled) setEnabled(false);
			});
		return () => {
			cancelled = true;
		};
	}, []);
	return enabled;
}

function ShareDialog({ project, onClose, onShare }) {
	const enabled = useShareEnabled();

	useEffect(() => {
		function onKey(event) {
			if (event.key === "Escape") onClose();
		}
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onClose]);

	useScrollLock(true);

	if (typeof document === "undefined") return null;

	function submit(event) {
		event.preventDefault();
		if (!enabled) return;
		onShare("start", project.domain);
		onClose();
	}

	return createPortal(
		<div className="fixed inset-0 z-50 flex items-center justify-center p-4">
			<button type="button" className="absolute inset-0 bg-ink/70" aria-label="Close" onClick={onClose} />
			<form
				role="dialog"
				aria-modal="true"
				aria-labelledby="share-title"
				onSubmit={submit}
				className="relative z-10 w-full max-w-md rounded-2xl border border-line bg-panel p-5 shadow-card"
			>
				<div className="mb-4 flex items-start justify-between gap-3">
					<div>
						<h2 id="share-title" className="m-0 text-lg font-extrabold tracking-tight">
							Share {project.domain}
						</h2>
						<p className="m-0 mt-0.5 text-[13px] text-muted">A temporary public https link, until you stop it.</p>
					</div>
					<button type="button" onClick={onClose} className="rounded-lg p-1.5 text-muted hover:bg-raised hover:text-fg" aria-label="Close">
						<IconClose />
					</button>
				</div>

				{enabled === false ? (
					<p className="m-0 rounded-xl border border-line bg-fg/[0.04] p-3 text-[13px] text-fg/90">
						Share links are off. They send the site&apos;s traffic through Cloudflare, so they need turning on first in{" "}
						<Link href="/settings/sharing" className="text-accent underline underline-offset-2">
							Settings → Sharing
						</Link>
						.
					</p>
				) : (
					<ul className="m-0 grid list-none gap-1.5 rounded-xl bg-fg/[0.04] p-3 text-[13px] text-fg/90">
						<li>
							<b className="text-warn">Anyone with the link can open the site</b>, including its admin sign-in page.
						</li>
						<li>The link goes through a Cloudflare quick tunnel: no account needed, but the traffic passes through Cloudflare.</li>
						{WORDPRESS.has(project.type) ? (
							<li>Pages opened through the link use it in their links; the site itself is not changed.</li>
						) : (
							<li>Links the site builds from its own address may still point to https://{project.domainFull}.</li>
						)}
						<li>It stops when you press Stop sharing, or when the site stops.</li>
					</ul>
				)}

				<div className="mt-5 flex justify-end gap-2">
					<button type="button" onClick={onClose} className="rounded-lg px-3 py-1.5 text-sm text-muted hover:text-fg">
						Cancel
					</button>
					{enabled === false ? null : (
						<button
							type="submit"
							autoFocus
							disabled={enabled === null}
							className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3.5 text-sm font-semibold text-ink hover:brightness-110 disabled:opacity-50"
						>
							<IconGlobe /> Create public link
						</button>
					)}
				</div>
			</form>
		</div>,
		document.body,
	);
}

export function ShareBanner({ project, busy, onShare }) {
	const [copied, setCopied] = useState(false);
	const [now, setNow] = useState(() => Date.now());
	const url = project.share?.url;

	useEffect(() => {
		if (!url) return undefined;
		const timer = setInterval(() => setNow(Date.now()), 30000);
		return () => clearInterval(timer);
	}, [url]);

	if (!url) return null;
	const since = sharedFor(project.share.started, now);

	async function copy() {
		try {
			await navigator.clipboard.writeText(url);
			setCopied(true);
			setTimeout(() => setCopied(false), 1500);
		} catch {
			setCopied(false);
		}
	}

	return (
		<section
			aria-label="Public link"
			className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-warn/50 bg-warn/10 px-4 py-3"
		>
			<div className="min-w-0 flex-1">
				<p className="m-0 flex items-center gap-1.5 text-[12px] font-semibold text-warn">
					<IconGlobe /> Shared publicly{since ? ` for ${since}` : ""}: anyone with this link can open the site
				</p>
				<a href={url} target="_blank" rel="noreferrer" className="mt-0.5 block break-all font-mono text-[15px] font-semibold text-fg hover:text-accent">
					{url}
				</a>
			</div>
			<div className="flex flex-wrap items-center gap-1.5">
				<CardButton label={copied ? "Copied" : "Copy"} icon={copied ? <IconCheck className="h-3.5 w-3.5" /> : <IconCopy className="h-3.5 w-3.5" />} onClick={copy} />
				<a
					href={url}
					target="_blank"
					rel="noreferrer"
					className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line px-2.5 text-[12px] font-semibold text-fg no-underline transition hover:border-accent/50 hover:text-accent"
				>
					<IconExternal className="h-3.5 w-3.5" /> Open
				</a>
				<CardButton
					label="Stop sharing"
					icon={<IconStop />}
					tone="stop"
					disabled={!!busy && busy !== "stop sharing"}
					loading={busy === "stop sharing"}
					onClick={() => onShare("stop", project.domain)}
				/>
			</div>
		</section>
	);
}
