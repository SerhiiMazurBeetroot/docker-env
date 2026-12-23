"use client";

import { Metric } from "../dashboard/card/parts";
import GlowChart from "../ui/GlowChart";
import { cpuScale } from "../../lib/chart";
import { databaseLabel } from "./database/useDatabaseInfo";
import { IconDatabase } from "../ui/Icons";
import { LED, Panel } from "./pageParts";

// What runs now: CPU and memory with the last minutes of CPU, and each container's state.
// What runs now and the database, beside the site's sections. What the open section shows
// itself is left out: the container list on Containers, the database panel on Database.
export default function SiteSidebar({ project, database, history, current, onTab, className = "" }) {
	return (
		<aside className={`grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5 xl:sticky xl:top-6 ${className}`}>
			<LivePanel project={project} history={history} onContainers={current === "containers" ? null : () => onTab("containers")} />
			{database?.dbType && current !== "database" ? <DatabasePanel database={database} onOpen={() => onTab("database")} /> : null}
		</aside>
	);
}

function LivePanel({ project, history, onContainers }) {
	const running = !!project.running;
	const resources = project.resources;
	const services = project.services || [];
	const up = services.filter((item) => item.running).length;
	const cpu = history?.cpu || [];
	const scale = cpuScale(cpu);

	return (
		<Panel
			title="Live"
			action={
				onContainers ? (
					<button type="button" onClick={onContainers} className="text-[12px] font-semibold text-accent hover:underline">
						Containers and logs →
					</button>
				) : null
			}
		>
			<div className="grid">
				{running ? (
					<div className="grid content-start gap-3 border-b border-line px-4 py-3">
						<div className="grid grid-cols-2 gap-2">
							<Metric boxed label="CPU" value={resources ? resources.cpu : "—"} warn={resources?.high} />
							<Metric boxed label="Memory" value={resources ? resources.mem : "—"} warn={resources?.high} />
						</div>
						<div>
							<GlowChart values={cpu} tone="c1" height={56} max={scale} grid />
							<p className="m-0 mt-1 text-[11px] text-muted">{cpu.length > 1 ? `CPU · last 5 min · scale 0–${scale}%` : "CPU · collecting samples…"}</p>
						</div>
					</div>
				) : (
					<p className="m-0 border-b border-line px-4 py-3 text-sm text-muted">Stopped. Start the site to see CPU and memory.</p>
				)}
				<div className="px-4 py-3">
					<p className={`m-0 text-xs text-muted ${onContainers ? "mb-2" : ""}`}>
						{services.length ? `${up} of ${services.length} containers running` : "No containers yet"}
					</p>
					<ul className={`m-0 list-none grid-cols-[minmax(0,1fr)] gap-1.5 p-0 ${onContainers ? "grid" : "hidden"}`}>
						{services.map((item) => (
							<li key={item.service || item.name} className="flex items-center gap-2 text-[13px]">
								<span
									className={`led h-1.5 w-1.5 shrink-0 ${item.running ? LED.running : item.health === "unhealthy" ? LED.unhealthy : LED.stopped}`}
								/>
								<span className="min-w-0 flex-1 truncate font-mono">{item.service || item.name}</span>
								<span className={`shrink-0 text-xs ${item.running ? "text-ok" : "text-muted"}`}>
									{item.running
										? item.health === "unhealthy"
											? "unhealthy"
											: "running"
										: !item.state || item.state === "missing"
											? "stopped"
											: item.state}
								</span>
							</li>
						))}
					</ul>
				</div>
			</div>
		</Panel>
	);
}

function DatabasePanel({ database, onOpen }) {
	return (
		<Panel title="Database">
			<div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
				<div className="flex min-w-0 items-center gap-3">
					<span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent">
						<IconDatabase className="h-4 w-4" />
					</span>
					<div className="min-w-0 text-sm">
						<p className="m-0 font-semibold">{databaseLabel(database.dbType)}</p>
						<p className="m-0 truncate font-mono text-xs text-muted">
							{database.dbName || "—"} ·{" "}
							<span className={database.running ? "text-ok" : "text-muted"}>{database.running ? "running" : "stopped"}</span>
						</p>
					</div>
				</div>
				<button
					type="button"
					onClick={onOpen}
					className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-line px-2.5 text-[12px] font-semibold text-fg hover:border-accent/50 hover:text-accent"
				>
					Backups, restore and search-replace →
				</button>
			</div>
		</Panel>
	);
}
