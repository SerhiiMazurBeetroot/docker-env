"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { sharedFor } from "../../lib/share";
import { CardButton } from "../dashboard/SiteCard";
import { IconCheck, IconCopy, IconExternal, IconGlobe, IconStop } from "../ui/Icons";
import Dialog, { BUTTON_CANCEL, BUTTON_PRIMARY, DialogFooter } from "../ui/Dialog";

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

	function submit(event) {
		event.preventDefault();
		if (!enabled) return;
		onShare("start", project.domain);
		onClose();
	}

	return (
		<Dialog
			open
			onClose={onClose}
			as="form"
			onSubmit={submit}
			title={`Share ${project.domain}`}
			subtitle="A temporary public https link, until you stop it."
		>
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

			<DialogFooter>
				<button type="button" onClick={onClose} className={BUTTON_CANCEL}>
					Cancel
				</button>
				{enabled === false ? null : (
					<button type="submit" autoFocus disabled={enabled === null} className={BUTTON_PRIMARY}>
						<IconGlobe /> Create public link
					</button>
				)}
			</DialogFooter>
		</Dialog>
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
				<a
					href={url}
					target="_blank"
					rel="noreferrer"
					className="mt-0.5 block break-all font-mono text-[15px] font-semibold text-fg hover:text-accent"
				>
					{url}
				</a>
			</div>
			<div className="flex flex-wrap items-center gap-1.5">
				<CardButton
					label={copied ? "Copied" : "Copy"}
					icon={copied ? <IconCheck className="h-3.5 w-3.5" /> : <IconCopy className="h-3.5 w-3.5" />}
					onClick={copy}
				/>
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
