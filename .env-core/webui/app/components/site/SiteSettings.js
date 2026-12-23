"use client";

import { useState } from "react";
import CardButton from "../ui/CardButton";
import { IconCheck, IconCopy, IconExternal, IconTrash, Spinner } from "../ui/Icons";
import SiteLimits from "./SiteLimits";

/*
 * Site page → Settings: where the site lives (files, with editor links), its CPU and memory
 * limits, its volumes and size, the env key names (never values), the last action, and Delete site at the end.
 */
export default function SiteSettings({ project, detail, error, deleting, onDelete }) {
	if (error) return <p className="m-0 text-sm text-danger">{error}</p>;
	if (!detail) {
		return (
			<p className="m-0 flex items-center gap-2 text-sm text-muted">
				<Spinner className="h-4 w-4" /> Loading settings…
			</p>
		);
	}
	const last = detail.lastAction;

	return (
		<div className="grid gap-5">
			<Card title="Files">
				<PathRow label="Project" path={detail.paths?.root} href={detail.editor?.root} />
				<PathRow label="Compose file" path={detail.paths?.composeFile} href={detail.editor?.compose} />
				<PathRow label="Env file" path={detail.paths?.envFile} href={detail.editor?.env} last />
				{detail.paths?.composeFile ? null : <p className="m-0 px-4 py-3 text-sm text-warn">No docker-compose.yml found.</p>}
			</Card>

			<SiteLimits project={project} />

			<Card title="Disk and volumes" aside={detail.disk?.project ? `Project size ${detail.disk.project}` : ""}>
				{detail.volumes?.length ? (
					<ul className="m-0 list-none p-0">
						{detail.volumes.map((item, index) => (
							<li
								key={`${item.service}-${item.source}-${item.destination}-${index}`}
								className={`grid grid-cols-1 gap-x-4 gap-y-0.5 px-4 py-2.5 text-sm sm:grid-cols-[8.5rem_minmax(0,1fr)] ${
									index < detail.volumes.length - 1 ? "border-b border-line" : ""
								}`}
							>
								<span className="text-muted">
									{item.service} <span className="text-[11px]">· {item.type}</span>
								</span>
								<span className="break-all font-mono text-[12px]">
									{item.source || "—"}
									{item.destination ? <span className="text-muted"> → {item.destination}</span> : null}
								</span>
							</li>
						))}
					</ul>
				) : (
					<p className="m-0 px-4 py-3 text-sm text-muted">No volumes.</p>
				)}
			</Card>

			{detail.env?.length ? (
				<Card title="Env keys" aside="names only, values are never shown">
					<ul className="m-0 flex list-none flex-wrap gap-1.5 p-4">
						{detail.env.map((item) => (
							<li key={item.key} className="inline-flex items-center gap-1 rounded-lg border border-line bg-raised px-2 py-1 font-mono text-[11px]">
								{item.key}
								{item.secret ? (
									<span className="rounded bg-danger/15 px-1 text-[9px] font-bold uppercase tracking-wide text-danger">secret</span>
								) : null}
								{!item.set ? <span className="text-[10px] text-muted">empty</span> : null}
							</li>
						))}
					</ul>
				</Card>
			) : null}

			{last ? (
				<Card title="Last action">
					<p className="m-0 px-4 py-3 text-sm">
						<span className="font-semibold">{last.action || "action"}</span>
						<span className={last.ok ? "text-ok" : "text-danger"}> {last.ok ? "ok" : "failed"}</span>
						<span className="text-muted"> · {formatWhen(last.at)}</span>
						{!last.ok && last.message ? <span className="mt-1 block text-danger">{last.message}</span> : null}
					</p>
				</Card>
			) : null}

			<section className="overflow-hidden rounded-2xl border border-danger/30 bg-danger/[0.04]">
				<div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4">
					<div className="min-w-0">
						<p className="m-0 text-sm font-semibold text-fg">Delete site</p>
						<p className="m-0 mt-0.5 text-xs text-muted">
							Stops the containers, then removes the site&apos;s files and its place in your list. Its images and volumes go too.
							Back up the database first if you need it.
						</p>
					</div>
					<CardButton label="Delete site" icon={<IconTrash />} tone="stop" loading={deleting} disabled={deleting} onClick={() => onDelete?.(project.domain)} />
				</div>
			</section>
		</div>
	);
}

function Card({ title, aside = "", children }) {
	return (
		<section className="overflow-hidden rounded-2xl border border-line bg-panel/90">
			<div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-muted">
				<span>{title}</span>
				{aside ? <span className="normal-case tracking-normal">{aside}</span> : null}
			</div>
			{children}
		</section>
	);
}

function PathRow({ label, path, href, last = false }) {
	if (!path) return null;
	return (
		<div className={`grid grid-cols-1 items-center gap-x-4 gap-y-0.5 px-4 py-2.5 text-sm sm:grid-cols-[8.5rem_minmax(0,1fr)_auto] ${last ? "" : "border-b border-line"}`}>
			<span className="text-muted">{label}</span>
			<span className="break-all font-mono text-[12px]">{path}</span>
			<span className="flex items-center gap-0.5">
				{href ? (
					<a href={href} className="rounded p-1 text-muted hover:bg-accent/15 hover:text-accent" title="Open in editor" aria-label={`Open ${label.toLowerCase()} in editor`}>
						<IconExternal className="h-3.5 w-3.5" />
					</a>
				) : null}
				<CopyButton value={path} />
			</span>
		</div>
	);
}

function CopyButton({ value }) {
	const [copied, setCopied] = useState(false);
	async function copy() {
		try {
			await navigator.clipboard.writeText(value);
			setCopied(true);
			window.setTimeout(() => setCopied(false), 1400);
		} catch {
			setCopied(false);
		}
	}
	return (
		<button type="button" onClick={copy} className="rounded p-1 text-muted hover:bg-accent/15 hover:text-accent" title="Copy path" aria-label="Copy path">
			{copied ? <IconCheck className="h-3.5 w-3.5 text-ok" /> : <IconCopy className="h-3.5 w-3.5" />}
		</button>
	);
}

function formatWhen(iso) {
	if (!iso) return "";
	const date = new Date(iso);
	return Number.isNaN(date.getTime()) ? iso : date.toLocaleString();
}
