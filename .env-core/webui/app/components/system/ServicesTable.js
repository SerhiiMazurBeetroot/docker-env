"use client";

import { useCallback, useLayoutEffect, useRef, useState } from "react";
import CardButton from "../ui/CardButton";
import StatusBadge from "../ui/StatusBadge";
import useDismiss from "../ui/useDismiss";
import { IconExternal, IconMore, IconPlay, IconRebuild, IconRestart, IconStop, IconTrash, Spinner } from "../ui/Icons";
import { dozzleContainerUrl, serviceKind } from "../../lib/projects";
import { uptimeFromStatus } from "../../lib/system";
import { waitLabel } from "../../lib/waiting";

const LINK_BUTTON =
	"inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-line px-2.5 text-[12px] font-semibold text-fg transition hover:border-accent/50 hover:text-accent";

// Nginx's less used actions. The menu is fixed to the window, so the table's scroll box
// on phones never cuts it off.
function NginxMenu({ busy, onRebuild, onClearLogs }) {
	const [open, setOpen] = useState(false);
	const [place, setPlace] = useState(null);
	const root = useRef(null);
	const button = useRef(null);
	const close = useCallback(() => setOpen(false), []);
	useDismiss(open, root, close);

	useLayoutEffect(() => {
		if (!open) return undefined;
		function measure() {
			const rect = button.current?.getBoundingClientRect();
			if (rect) setPlace({ top: rect.bottom + 6, right: Math.max(8, window.innerWidth - rect.right) });
		}
		measure();
		window.addEventListener("resize", close);
		window.addEventListener("scroll", close, true);
		return () => {
			window.removeEventListener("resize", close);
			window.removeEventListener("scroll", close, true);
		};
	}, [open, close]);

	function item(label, icon, handler, { disabled = false, title = "" } = {}) {
		return (
			<button
				type="button"
				role="menuitem"
				disabled={disabled}
				title={title || undefined}
				onClick={() => {
					setOpen(false);
					handler?.();
				}}
				className="flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] font-semibold text-fg hover:bg-fg/10 disabled:pointer-events-none disabled:opacity-40"
			>
				{icon}
				{label}
			</button>
		);
	}

	return (
		<div className="relative" ref={root}>
			<button
				ref={button}
				type="button"
				title="More Nginx actions"
				aria-label="More Nginx actions"
				aria-haspopup="menu"
				aria-expanded={open}
				onClick={() => setOpen((value) => !value)}
				className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-fg/10 hover:text-fg"
			>
				{busy ? <Spinner className="h-3.5 w-3.5" /> : <IconMore />}
			</button>
			{open && place ? (
				<div
					role="menu"
					style={{ top: place.top, right: place.right }}
					className="fixed z-50 w-64 max-w-[calc(100vw-1rem)] overflow-hidden rounded-xl border border-line bg-panel py-1 text-left shadow-card"
				>
					{item("Rebuild", <IconRebuild />, onRebuild, { disabled: busy })}
					{item("Clear logs…", <IconTrash className="h-4 w-4" />, onClearLogs, { disabled: busy })}
					<div className="my-1 border-t border-line" />
					<p className="m-0 px-3 py-2 text-[12px] text-muted">
						<span className="font-semibold text-fg">Reset SSL</span> is in the terminal: System → Nginx proxy. It asks
						for your password and stops the Web UI.
					</p>
				</div>
			) : null}
		</div>
	);
}

function ServiceRow({ service, usage, action, pendingExpect, onAction, onLogs, onClearLogs, clearing, active, dozzleBase }) {
	const running = !!service.running;
	const waiting = !!action || !!pendingExpect;
	const kind = waiting ? "waiting" : serviceKind(service);
	const canAct = (service.actions || []).includes("start");
	const ui = (service.urls || []).find((item) => item.key === "UI");
	const uptime = running ? uptimeFromStatus(service.status) : "";

	return (
		<tr>
			<th scope="row" className="px-4 py-3 text-left align-middle font-normal">
				<div className="text-sm font-semibold">{service.name}</div>
				<button
					type="button"
					title="Follow its log in the console"
					onClick={() => onLogs?.(service.container, service.name)}
					className={`font-mono text-[11px] ${active ? "text-accent" : "text-muted hover:text-accent"}`}
				>
					{service.container}
				</button>
			</th>
			<td className="px-4 py-3">
				<StatusBadge running={running} compact waiting={waiting} label={waiting ? waitLabel(pendingExpect, action) : kind} kind={kind} />
			</td>
			<td className="px-4 py-3 font-mono text-[12px]">{uptime || <span className="text-muted">—</span>}</td>
			<td className="px-4 py-3 font-mono text-[12px]">{usage?.cpu || <span className="text-muted">—</span>}</td>
			<td className="px-4 py-3 font-mono text-[12px]">{usage?.mem || <span className="text-muted">—</span>}</td>
			<td className="px-4 py-3 font-mono text-[12px] text-chip">
				{(service.ports || []).length ? service.ports.join(" · ") : <span className="text-muted">—</span>}
			</td>
			{/* One cell per action, so each button sits in the same column on every row. */}
			<td className="w-px py-3 pl-4 pr-1">
				<CardButton label="Logs" onClick={() => onLogs?.(service.container, service.name)} />
			</td>
			<td className="w-px px-1 py-3">
				<a
					href={service.id === "dozzle" && ui ? ui.url : dozzleContainerUrl(service.container, dozzleBase)}
					target="_blank"
					rel="noreferrer"
					title={service.id === "dozzle" ? "Open Dozzle" : "Open in Dozzle"}
					aria-label={service.id === "dozzle" ? "Open Dozzle" : `Open ${service.name} in Dozzle`}
					className={`${LINK_BUTTON} w-8 px-0`}
				>
					<IconExternal className="h-3.5 w-3.5" />
				</a>
			</td>
			{canAct ? (
				<>
					<td className="w-px px-1 py-3">
						<CardButton
							label="Restart"
							icon={<IconRestart />}
							disabled={!running || waiting}
							loading={action === "restart"}
							onClick={() => onAction("restart", service.id)}
						/>
					</td>
					<td className="w-px px-1 py-3">
						{running ? (
							<CardButton
								label="Stop"
								tone="stop"
								icon={<IconStop />}
								disabled={waiting}
								loading={action === "stop" || (waiting && pendingExpect === "stopped" && !action)}
								onClick={() => onAction("stop", service.id)}
							/>
						) : (
							<CardButton
								label="Start"
								tone="start"
								icon={<IconPlay />}
								disabled={waiting}
								loading={action === "start" || (waiting && pendingExpect === "running" && !action)}
								onClick={() => onAction("start", service.id)}
							/>
						)}
					</td>
					<td className="w-px py-3 pl-1 pr-4">
						{service.id === "nginx" ? (
							<NginxMenu busy={waiting || clearing} onRebuild={() => onAction("rebuild", "nginx")} onClearLogs={onClearLogs} />
						) : null}
					</td>
				</>
			) : (
				<td colSpan={3} className="py-3 pl-1 pr-4 text-[11px] leading-tight text-muted">
					Restart it from the terminal: System → Web UI
				</td>
			)}
		</tr>
	);
}

/* System page: docker-env's own containers, one row each. */
export default function ServicesTable({
	services,
	resources,
	busy,
	pending,
	onAction,
	onLogs,
	onClearLogs,
	clearing,
	logContainer,
	dozzleBase,
}) {
	const running = services.filter((item) => item.running).length;

	return (
		<section className="overflow-hidden rounded-2xl border border-line bg-panel/90" aria-label="Services">
			<div className="flex items-baseline gap-2.5 px-4 py-3">
				<h3 className="m-0 text-[15px] font-semibold">Services</h3>
				<span className="font-mono text-[12px] text-muted">
					{running}/{services.length} running
				</span>
			</div>
			<div className="overflow-x-auto border-t border-line">
				<table className="w-full min-w-[820px] border-separate border-spacing-0 whitespace-nowrap text-sm [&_tbody_tr:last-child>*]:border-b-0 [&_tbody_tr>*]:border-b [&_tbody_tr>*]:border-line">
					<thead>
						<tr className="bg-raised text-left font-mono text-[10px] uppercase tracking-[0.12em] text-muted">
							<th scope="col" className="w-[20%] px-4 py-2.5 font-semibold">
								Service
							</th>
							<th scope="col" className="w-[12%] px-4 py-2.5 font-semibold">
								State
							</th>
							<th scope="col" className="w-[11%] px-4 py-2.5 font-semibold">
								Uptime
							</th>
							<th scope="col" className="w-[8%] px-4 py-2.5 font-semibold">
								CPU
							</th>
							<th scope="col" className="w-[9%] px-4 py-2.5 font-semibold">
								Memory
							</th>
							<th scope="col" className="w-[10%] px-4 py-2.5 font-semibold">
								Ports
							</th>
							<th scope="col" colSpan={5} className="px-4 py-2.5 font-semibold">
								Actions
							</th>
						</tr>
					</thead>
					<tbody>
						{services.map((service) => (
							<ServiceRow
								key={service.id || service.container}
								service={service}
								usage={resources[service.container]}
								action={busy[`system:${service.id}`]}
								pendingExpect={pending[`system:${service.id}`]}
								onAction={onAction}
								onLogs={onLogs}
								onClearLogs={onClearLogs}
								clearing={clearing}
								active={logContainer === service.container}
								dozzleBase={dozzleBase}
							/>
						))}
					</tbody>
				</table>
			</div>
		</section>
	);
}
