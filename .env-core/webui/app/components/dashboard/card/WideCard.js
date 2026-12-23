"use client";

import Link from "next/link";
import GlowChart from "../../ui/GlowChart";
import { cpuScale } from "../../../lib/chart";
import { LIFT, Metric, STATUS_TEXT, PROGRESS } from "./parts";

// Display → Comfortable: one wide card per row, with a CPU chart, containers and links.
export default function WideCard({ card }) {
	const {
		project,
		selected,
		kind,
		statusLabel,
		waiting,
		frame,
		stripe,
		tile,
		nameLink,
		hostLink,
		meta,
		errorHint,
		shareBadge,
		xdebugBadge,
		usedLabel,
		services,
		runningServices,
		resources,
		showMetrics,
		alerts,
		primaryAction,
		openButton,
		adminButton,
		menu,
		cloneDialog,
		details,
		cpuHistory,
		tone,
	} = card;
	const scale = cpuScale(cpuHistory);
	const chart = (
		<div>
			<GlowChart values={cpuHistory} tone={tone} height={96} max={scale} grid />
			<p className="m-0 mt-1 font-mono text-[10px] uppercase tracking-[0.12em] text-muted">
				{cpuHistory.length > 1 ? `CPU · last 5 min · scale 0–${scale}%` : "CPU · collecting samples…"}
			</p>
		</div>
	);

	return (
		<article
			aria-label={`${project.domain}, ${statusLabel}${project.xdebug ? ", Xdebug on" : ""}`}
			className={`group relative grid min-w-0 gap-x-6 gap-y-4 rounded-2xl border bg-panel/90 p-5 transition hover:border-accent/40 ${
				showMetrics || details ? "lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]" : ""
			} ${frame} ${selected ? "ring-1 ring-accent/50" : ""}`}
		>
			{stripe}
			<div className="flex min-w-0 flex-col gap-4">
				<header className="flex items-start gap-3">
					{tile("lg")}
					<div className="min-w-0 flex-1">
						<h3 className="m-0 break-words font-display text-[20px] font-semibold leading-snug">{nameLink("")}</h3>
						{hostLink}
						{meta ? <p className="m-0 mt-0.5 truncate font-mono text-[11px] text-muted">{meta}</p> : null}
					</div>
					<div className="flex shrink-0 flex-col items-end gap-1">
						{project.guide ? (
							<Link href={project.guide} className="relative text-[11px] text-muted hover:text-accent">
								Guide
							</Link>
						) : null}
					</div>
				</header>

				<div className={`${LIFT} flex items-center gap-2 text-[12px]`}>
					<span className={`font-semibold capitalize ${STATUS_TEXT[kind] || "text-muted"}`}>{statusLabel}</span>
					{errorHint}
					{shareBadge}
					{xdebugBadge}
					{services.length ? (
						<span className="font-mono text-muted">
							· {runningServices}/{services.length} containers
						</span>
					) : null}
					{usedLabel ? <span className="text-muted">·</span> : null}
					{usedLabel}
				</div>

				{waiting ? (
					<div className="h-[3px] overflow-hidden rounded-full bg-raised">
						<span className={`progress-slide block h-full w-2/5 rounded-full ${PROGRESS[kind] || PROGRESS.waiting}`} />
					</div>
				) : null}

				{alerts}

				{showMetrics ? (
					<div className={`${LIFT} grid grid-cols-3 gap-2`}>
						<Metric boxed label="CPU" value={resources ? resources.cpu : "—"} warn={resources?.high} />
						<Metric boxed label="Memory" value={resources ? resources.mem : "—"} warn={resources?.high} />
						<Metric boxed label="Mem %" value={resources?.memPerc ? resources.memPerc : "—"} hint="Share of the memory Docker can use" />
					</div>
				) : null}

				<footer className={`${LIFT} mt-auto flex flex-wrap items-center gap-2 pt-1`}>
					{primaryAction}
					{openButton}
					{adminButton}
					<div className="ml-auto flex items-center gap-1">{menu}</div>
				</footer>
				{cloneDialog}
			</div>

			{showMetrics || details ? (
				<div className={`${LIFT} flex min-w-0 flex-col gap-4 lg:border-l lg:border-line lg:pl-6`}>
					{showMetrics ? chart : null}
					{details}
				</div>
			) : null}
		</article>
	);
}
