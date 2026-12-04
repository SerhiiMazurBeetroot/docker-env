"use client";

import { dozzleContainerUrl } from "../../lib/projects";
import { CardButton } from "../dashboard/SiteCard";
import { IconExternal, IconPlay, IconStop } from "../ui/Icons";

/*
 * Site page → Containers: one row per service with its state, published ports and actions.
 * Logs open in the console; Dozzle opens the same logs in its own tab.
 */
export default function SiteContainers({ project, detail, busy, pending, logContainer, dozzleBase, onLogs, onServiceAction }) {
	const services = project.services || [];
	const siteWaiting = !!busy[project.domain] || !!pending[project.domain];
	const ports = detail?.ports || [];

	if (!services.length) {
		return (
			<div className="rounded-2xl border border-dashed border-line bg-panel/60 px-6 py-12 text-center text-muted">
				This site has no containers yet. Start or rebuild it to create them.
			</div>
		);
	}

	return (
		<section className="overflow-hidden rounded-2xl border border-line bg-panel/90">
			<div className="flex items-center justify-between border-b border-line px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-muted">
				<span>Containers</span>
				<span className="font-mono normal-case tracking-normal">
					{services.filter((item) => item.running).length}/{services.length} running
				</span>
			</div>
			<ul className="m-0 list-none p-0">
				{services.map((item, index) => {
					const service = item.service || item.name;
					const container = item.name || item.service;
					const busyKey = `svc:${project.domain}:${service}`;
					const waiting = !!busy[busyKey] || !!pending[busyKey] || siteWaiting;
					const missing = item.state === "missing";
					const published = ports.filter((port) => port.service === service && port.published);
					const health = item.health && item.health !== "none" ? item.health : "";
					return (
						<li
							key={service}
							className={`grid grid-cols-1 items-center gap-x-4 gap-y-2 px-4 py-3 text-sm sm:grid-cols-[minmax(0,1fr)_auto] ${
								index < services.length - 1 ? "border-b border-line" : ""
							} ${logContainer === container ? "bg-accent/[0.06]" : ""}`}
						>
							<div className="min-w-0">
								<p className="m-0 flex flex-wrap items-center gap-2">
									<span className={`h-2 w-2 shrink-0 rounded-full ${item.running ? "bg-ok" : missing ? "bg-fg/20" : "bg-muted/60"}`} aria-hidden />
									<span className="font-semibold text-fg">{service}</span>
									<span className="font-mono text-[12px] text-muted">{container}</span>
								</p>
								<p className="m-0 mt-0.5 flex flex-wrap gap-x-3 pl-4 text-xs text-muted">
									<span className={health === "unhealthy" ? "text-danger" : ""}>
										{missing ? "not created" : item.status || item.state || "unknown"}
										{health ? ` · ${health}` : ""}
									</span>
									{published.map((port) => (
										<span key={`${port.published}-${port.target}`} className="font-mono">
											:{port.published} → {port.target}
										</span>
									))}
								</p>
							</div>
							<div className="flex flex-wrap items-center gap-1.5 pl-4 sm:pl-0">
								<button
									type="button"
									onClick={() => onLogs?.(container, service)}
									disabled={missing}
									aria-pressed={logContainer === container}
									className="inline-flex h-8 items-center rounded-lg border border-line px-2.5 text-[12px] font-semibold text-fg hover:border-accent/50 hover:text-accent disabled:pointer-events-none disabled:opacity-40"
								>
									Logs
								</button>
								{!missing ? (
									<a
										href={dozzleContainerUrl(container, dozzleBase)}
										target="_blank"
										rel="noreferrer"
										title="Open the logs in Dozzle"
										className="inline-flex h-8 items-center gap-1 rounded-lg border border-line px-2.5 text-[12px] font-semibold text-fg no-underline hover:border-accent/50 hover:text-accent"
									>
										<IconExternal className="h-3.5 w-3.5" /> Dozzle
									</a>
								) : null}
								{item.running ? (
									<CardButton
										label="Stop"
										icon={<IconStop />}
										tone="stop"
										disabled={waiting}
										loading={busy[busyKey] === `stop ${service}`}
										onClick={() => onServiceAction?.("stop", project.domain, service)}
									/>
								) : (
									<CardButton
										label="Start"
										icon={<IconPlay />}
										tone="start"
										disabled={waiting || missing}
										loading={busy[busyKey] === `start ${service}`}
										onClick={() => onServiceAction?.("start", project.domain, service)}
									/>
								)}
							</div>
						</li>
					);
				})}
			</ul>
		</section>
	);
}
