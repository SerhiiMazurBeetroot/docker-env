"use client";

import GlowChart from "../ui/GlowChart";

function formatBytes(bytes) {
	if (!bytes) return "0 MB";
	if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(0)} MB`;
	return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}

/*
 * One line of live numbers next to the Sites title: sites running, containers up, and
 * CPU and memory with a small sparkline. Hovering (or focusing) CPU or memory shows the
 * full 5-minute chart. Replaces the four large tiles that used to sit above the toolbar.
 */
export default function SummaryStats({ projects, history }) {
	if (!projects) return null;
	const sites = projects.length;
	const running = projects.filter((item) => item.running).length;
	const services = projects.flatMap((item) => item.services || []);
	const servicesUp = services.filter((item) => item.running).length;
	const stats = projects.filter((item) => item.running && item.resources).map((item) => item.resources);
	const cpu = stats.reduce((sum, item) => sum + (Number(item.cpuValue) || 0), 0);
	const mem = stats.reduce((sum, item) => sum + (Number(item.memValue) || 0), 0);
	const sampled = (history?.cpu || []).length > 1;

	return (
		<ul className="m-0 flex list-none flex-wrap items-center gap-1.5 p-0" aria-label="Summary">
			<Chip>
				<span className={`h-2 w-2 rounded-full ${running ? "bg-ok" : "bg-muted/50"}`} aria-hidden />
				<span className="tabular-nums text-fg">{running}</span> of {sites} running
			</Chip>
			<Chip>
				<span className="tabular-nums text-fg">{servicesUp}</span> of {services.length} containers
			</Chip>
			<ChartChip
				label="CPU"
				value={`${cpu.toFixed(cpu >= 10 ? 0 : 1)}%`}
				values={history?.cpu || []}
				tone="c1"
				sampled={sampled}
			/>
			<ChartChip label="Memory" value={formatBytes(mem)} values={history?.mem || []} tone="c2" sampled={sampled} alignEnd />
		</ul>
	);
}

function Chip({ children }) {
	return (
		<li className="inline-flex h-7 items-center gap-1.5 rounded-full border border-line bg-panel/80 px-2.5 text-[12px] text-muted">
			{children}
		</li>
	);
}

// alignEnd: the popup opens toward the left, for the last chip (on a phone it would
// otherwise stick out past the right edge).
function ChartChip({ label, value, values, tone, sampled, alignEnd = false }) {
	return (
		<li
			tabIndex={0}
			className="group relative inline-flex h-7 items-center gap-1.5 rounded-full border border-line bg-panel/80 px-2.5 text-[12px] text-muted outline-none focus-visible:border-accent/50"
		>
			{label} <span className="font-mono tabular-nums text-fg">{value}</span>
			<span className="w-10" aria-hidden>
				<GlowChart values={values} tone={tone} height={14} />
			</span>
			<div
				role="tooltip"
				className={`pointer-events-none invisible absolute ${alignEnd ? "right-0" : "left-0"} top-[calc(100%+0.4rem)] z-40 w-[min(16rem,calc(100vw-2rem))] rounded-xl border border-line bg-panel p-3 opacity-0 shadow-card transition group-hover:visible group-hover:opacity-100 group-focus-visible:visible group-focus-visible:opacity-100`}
			>
				<div className="flex items-baseline justify-between gap-2">
					<span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted">{label}</span>
					<span className="font-mono text-lg tabular-nums text-fg">{value}</span>
				</div>
				<p className="m-0 text-[11px] text-muted">{sampled ? "All running sites, last 5 minutes" : "Waiting for samples"}</p>
				<div className="mt-2">
					<GlowChart values={values} tone={tone} height={48} />
				</div>
			</div>
		</li>
	);
}
