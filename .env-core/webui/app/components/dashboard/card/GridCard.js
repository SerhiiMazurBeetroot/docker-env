"use client";

import GlowChart from "../../ui/GlowChart";
import { cpuScale } from "../../../lib/chart";
import { LIFT, Metric, STATUS_TEXT, PROGRESS } from "./parts";

// Display → Grid: small tiles, many per row. Tiles in a row share a height.
export default function GridCard({ card }) {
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
		running,
		alerts,
		primaryAction,
		openButton,
		adminButton,
		menu,
		cloneDialog,
		cpuHistory,
		tone,
	} = card;
	const scale = cpuScale(cpuHistory);
	return (
		<article
			aria-label={`${project.domain}, ${statusLabel}${project.xdebug ? ", Xdebug on" : ""}`}
			className={`group relative flex min-w-0 flex-col gap-3 rounded-2xl border bg-panel/90 p-3.5 transition hover:border-accent/40 ${frame} ${
				selected ? "ring-1 ring-accent/50" : ""
			}`}
		>
			{stripe}
			<header className="flex items-start gap-3">
				{tile("md")}
				<div className="min-w-0 flex-1">
					<h3 className="m-0 flex min-w-0 font-display text-[15px] font-semibold leading-snug">{nameLink("", true)}</h3>
					<div className="flex min-w-0">{hostLink}</div>
					{meta ? (
						<p className="m-0 mt-0.5 truncate font-mono text-[11px] text-muted" title={meta}>
							{meta}
						</p>
					) : null}
				</div>
			</header>

			<div className={`${LIFT} flex items-center gap-2 text-[12px]`}>
				<span className={`font-semibold capitalize ${STATUS_TEXT[kind] || "text-muted"}`}>{statusLabel}</span>
				{errorHint}
				{shareBadge}
				{xdebugBadge}
				{usedLabel ? <span className="min-w-0 truncate">{usedLabel}</span> : null}
				{services.length ? (
					<span className="ml-auto shrink-0 font-mono text-muted">
						{runningServices}/{services.length} containers
					</span>
				) : null}
			</div>

			{waiting ? (
				<div className="h-[3px] overflow-hidden rounded-full bg-raised">
					<span className={`progress-slide block h-full w-2/5 rounded-full ${PROGRESS[kind] || PROGRESS.waiting}`} />
				</div>
			) : null}

			{alerts}

			{/* CPU and memory only while running. The card still stretches to its row's height,
			    with the footer at the bottom, so cards in a row stay level. */}
			{running ? (
				<div className="flex items-end gap-3">
					<div className="grid shrink-0 grid-cols-2 gap-3">
						<Metric label="CPU" value={resources ? resources.cpu : "—"} warn={resources?.high} />
						<Metric label="Mem" value={resources ? resources.mem : "—"} warn={resources?.high} />
					</div>
					<div className="min-w-0 flex-1" title={`CPU · last 5 min · scale 0–${scale}%`}>
						<GlowChart values={cpuHistory} tone={tone} height={34} max={scale} />
					</div>
				</div>
			) : null}

			<footer className={`${LIFT} mt-auto flex items-center gap-1.5 border-t border-line pt-3`}>
				{primaryAction}
				{openButton}
				{adminButton}
				<div className="ml-auto flex items-center gap-1">{menu}</div>
			</footer>
			{cloneDialog}
		</article>
	);
}
