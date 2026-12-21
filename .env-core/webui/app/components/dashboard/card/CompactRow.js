"use client";

import { InlineMetric, LIFT, STATUS_TEXT, PROGRESS } from "./parts";

// Display → Compact: one line per site, columns lined up down the list.
export default function CompactRow({ card }) {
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
		siteMissing,
		primaryAction,
		openButton,
		adminButton,
		menu,
		cloneDialog,
	} = card;
	return (
		<article
			aria-label={`${project.domain}, ${statusLabel}${project.xdebug ? ", Xdebug on" : ""}`}
			className={`group relative flex min-w-0 flex-col gap-2 rounded-xl border bg-panel/90 px-3 py-2 transition hover:border-accent/40 ${frame} ${
				selected ? "ring-1 ring-accent/50" : ""
			}`}
		>
			{stripe}
			<div className="flex flex-wrap items-center gap-x-4 gap-y-2">
				<div className="flex min-w-0 flex-[1_1_16rem] items-center gap-2.5">
					{tile("sm")}
					<div className="flex min-w-0 flex-col">
						{nameLink("font-display text-[14px] font-semibold leading-tight", true)}
						{hostLink}
					</div>
				</div>
				<span className="w-36 shrink-0 truncate font-mono text-[11px] text-muted" title={meta || undefined}>
					{meta}
				</span>
				<span className={`${LIFT} inline-flex w-24 shrink-0 items-center gap-1`}>
					<span className={`text-[12px] font-semibold capitalize ${STATUS_TEXT[kind] || "text-muted"}`}>{statusLabel}</span>
					{errorHint}
					{shareBadge}
					{xdebugBadge}
				</span>
				<div className="flex shrink-0 items-center gap-4 font-mono text-[12px] tabular-nums">
					{/* Fixed width, empty while stopped: compact rows keep their columns lined up. */}
					<span className="inline-flex w-52 shrink-0 items-center gap-4">
						{showMetrics ? (
							<>
								<InlineMetric label="CPU" value={resources ? resources.cpu : "—"} warn={resources?.high} />
								<InlineMetric label="MEM" value={resources ? resources.mem : "—"} warn={resources?.high} />
							</>
						) : (
							usedLabel
						)}
					</span>
					{services.length ? (
						<span className="text-muted" title="Running containers">
							{runningServices}/{services.length}
						</span>
					) : null}
				</div>
				<div className={`${LIFT} ml-auto flex shrink-0 items-center gap-1`}>
					{primaryAction}
					{openButton}
					{/* Sites without an admin page keep its space, so compact rows line up. */}
					{adminButton || <span className="inline-block h-8 w-8" aria-hidden />}
					{menu}
				</div>
			</div>
			{siteMissing || project.crash ? <div className="grid gap-1.5">{alerts}</div> : null}
			{cloneDialog}
			{waiting ? (
				<span className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
					<span className="absolute inset-x-0 bottom-0 h-[2px] overflow-hidden bg-raised">
						<span className={`progress-slide block h-full w-2/5 ${PROGRESS[kind] || PROGRESS.waiting}`} />
					</span>
				</span>
			) : null}
		</article>
	);
}
