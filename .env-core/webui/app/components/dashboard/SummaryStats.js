"use client";

import GlowChart from "../ui/GlowChart";
import { cpuScale } from "../../lib/chart";
import { formatBytes } from "../../lib/format";

/*
 * One line of live numbers next to the Sites title: sites running, containers up, and
 * CPU and memory with a small sparkline. Hovering (or focusing) CPU or memory shows the
 * full 5-minute chart. Phones leave out the containers and the sparklines, so the line
 * stays short. Replaces the four large tiles that used to sit above the toolbar.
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
	const scale = cpuScale(history?.cpu);
	const sampled = (history?.cpu || []).length > 1;

	return (
		<ul className="relative m-0 flex list-none flex-wrap items-center gap-1.5 p-0" aria-label="Summary">
			<Chip>
				<span className={`h-2 w-2 rounded-full ${running ? "bg-ok" : "bg-muted/50"}`} aria-hidden />
				<span className="tabular-nums text-fg">{running}</span> of {sites} running
			</Chip>
			<Chip className="hidden sm:inline-flex">
				<span className="tabular-nums text-fg">{servicesUp}</span> of {services.length} containers
			</Chip>
			<ChartChip label="CPU" value={`${cpu.toFixed(cpu >= 10 ? 0 : 1)}%`} values={history?.cpu || []} tone="c1" max={scale} sampled={sampled} />
			<ChartChip label="Memory" value={formatBytes(mem)} values={history?.mem || []} tone="c2" sampled={sampled} alignEnd />
		</ul>
	);
}

// One fact in a header's summary line (also the System page's).
export function Chip({ children, className = "inline-flex" }) {
	return (
		<li className={`${className} h-7 items-center gap-1.5 rounded-full border border-line bg-panel/80 px-2.5 text-[12px] text-muted`}>
			{children}
		</li>
	);
}

// The popup opens toward the left below `xl`, and always for the last chip (alignEnd), so it
// never sticks out past the right edge. On phones it lines up with the whole line, not its chip.
function ChartChip({ label, value, values, tone, max, sampled, alignEnd = false }) {
	return (
		<li
			tabIndex={0}
			className="group inline-flex h-7 items-center gap-1.5 rounded-full border border-line bg-panel/80 px-2.5 text-[12px] text-muted outline-none focus-visible:border-accent/50 sm:relative"
		>
			{label} <span className="font-mono tabular-nums text-fg">{value}</span>
			<span className="hidden w-10 sm:block" aria-hidden>
				<GlowChart values={values} tone={tone} height={14} max={max} />
			</span>
			<div
				role="tooltip"
				className={`pointer-events-none invisible absolute ${alignEnd ? "right-0" : "right-0 xl:left-0 xl:right-auto"} top-[calc(100%+0.4rem)] z-40 w-[min(16rem,calc(100vw-2rem))] rounded-xl border border-line bg-panel p-3 opacity-0 shadow-card transition group-hover:visible group-hover:opacity-100 group-focus-visible:visible group-focus-visible:opacity-100`}
			>
				<div className="flex items-baseline justify-between gap-2">
					<span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted">{label}</span>
					<span className="font-mono text-lg tabular-nums text-fg">{value}</span>
				</div>
				<p className="m-0 text-[11px] text-muted">{sampled ? `All running sites, last 5 minutes${max ? ` · scale 0–${max}%` : ""}` : "Waiting for samples"}</p>
				<div className="mt-2">
					<GlowChart values={values} tone={tone} height={48} max={max} />
				</div>
			</div>
		</li>
	);
}
