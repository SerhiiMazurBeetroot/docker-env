"use client";

import { useCallback, useLayoutEffect, useRef, useState } from "react";
import CardButton from "../ui/CardButton";
import StatusBadge from "../ui/StatusBadge";
import useDismiss from "../ui/useDismiss";
import { IconExternal, IconMore, IconPlay, IconRebuild, IconRestart, IconStop, IconTrash, Spinner } from "../ui/Icons";
import { Metric } from "../dashboard/card/parts";
import { Panel } from "../site/pageParts";
import { dozzleContainerUrl, serviceKind } from "../../lib/projects";
import { uptimeFromStatus } from "../../lib/system";
import { waitLabel } from "../../lib/waiting";

const LINK_BUTTON =
	"inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-line px-2.5 text-[12px] font-semibold text-fg no-underline transition hover:border-accent/50 hover:text-accent";

// Nginx's less used actions. The menu is fixed to the window, so no card's
// overflow ever cuts it off.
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
		<div className="relative -my-1.5 -ml-1 -mr-2" ref={root}>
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

// What each service does, in plain words, under its name.
const ABOUT = {
	nginx: "Sends every *.local address to its site, over HTTPS",
	dozzle: "Shows the logs of every container in the browser",
	webui: "This page",
};

// One of docker-env's own containers, as a card: what it does and its state, how long it
// has been up, CPU, memory and published ports, and its actions along the bottom. Each
// button says what it opens: Logs (the console here), Dozzle (its logs there), Open (its
// own page, for Dozzle). Nginx's menu sits in the header, so the buttons of every card fit
// one row and line up. The four parts of a card are rows shared with the cards next to it
// (subgrid), so they stay level when one description wraps.
function ServiceCard({ service, usage, action, pendingExpect, onAction, onLogs, onClearLogs, clearing, active, dozzleBase }) {
	const running = !!service.running;
	const waiting = !!action || !!pendingExpect;
	const kind = waiting ? "waiting" : serviceKind(service);
	const canAct = (service.actions || []).includes("start");
	const ui = (service.urls || []).find((item) => item.key === "UI");
	const uptime = running ? uptimeFromStatus(service.status) : "";
	const ports = service.ports || [];

	return (
		<li
			aria-label={`${service.name}, ${kind}`}
			className={`row-span-4 grid min-w-0 grid-cols-1 grid-rows-subgrid gap-3.5 rounded-xl border bg-raised/40 p-3.5 ${active ? "border-accent/50" : "border-line"}`}
		>
			<div>
				<div className="flex items-center gap-2.5">
					<h4 className="m-0 min-w-0 flex-1 truncate font-display text-[15px] font-semibold">{service.name}</h4>
					<StatusBadge running={running} compact waiting={waiting} label={waiting ? waitLabel(pendingExpect, action) : kind} kind={kind} />
					{service.id === "nginx" ? (
						<NginxMenu busy={waiting || clearing} onRebuild={() => onAction("rebuild", "nginx")} onClearLogs={onClearLogs} />
					) : null}
				</div>
				{ABOUT[service.id] ? <p className="m-0 mt-0.5 text-[12px] text-muted">{ABOUT[service.id]}</p> : null}
				<p className="m-0 mt-1 truncate font-mono text-[11px] text-muted/80" title="Container name">
					{service.container}
				</p>
			</div>

			<div className="grid grid-cols-3 gap-3">
				<Metric label="Up for" value={uptime || "—"} />
				<Metric label="CPU" value={usage?.cpu || "—"} />
				<Metric label="Memory" value={usage?.mem || "—"} />
			</div>

			<div className="flex items-baseline gap-3">
				<p className="m-0 font-mono text-[10px] uppercase tracking-[0.12em] text-muted">Ports</p>
				<ul className="m-0 flex min-h-[22px] list-none flex-wrap gap-1.5 p-0">
					{ports.length ? (
						ports.map((port) => (
							<li key={port} className="rounded-md bg-fg/[0.07] px-1.5 py-0.5 font-mono text-[11px] text-chip">
								{port}
							</li>
						))
					) : (
						<li className="text-[12px] text-muted">None published</li>
					)}
				</ul>
			</div>

			<div className="flex flex-wrap items-center gap-1.5 border-t border-line pt-3">
				<CardButton label="Logs" onClick={() => onLogs?.(service.container, service.name)} />
				{service.id === "dozzle" && ui ? (
					<a href={ui.url} target="_blank" rel="noreferrer" title="Open Dozzle in a new tab" className={LINK_BUTTON}>
						<IconExternal className="h-3.5 w-3.5" /> Open
					</a>
				) : (
					<a
						href={dozzleContainerUrl(service.container, dozzleBase)}
						target="_blank"
						rel="noreferrer"
						title={`Open the logs of ${service.name} in Dozzle`}
						className={LINK_BUTTON}
					>
						<IconExternal className="h-3.5 w-3.5" /> Dozzle
					</a>
				)}
				{canAct ? (
					<div className="ml-auto flex items-center gap-1.5">
						<CardButton
							label="Restart"
							icon={<IconRestart />}
							iconOnly
							disabled={!running || waiting}
							loading={action === "restart"}
							onClick={() => onAction("restart", service.id)}
						/>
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
					</div>
				) : (
					<span className="min-w-0 flex-1 text-right text-[11px] leading-tight text-muted">
						Restart in terminal: <span className="block">System → Web UI</span>
					</span>
				)}
			</div>
		</li>
	);
}

/* System page: docker-env's own containers (Nginx, Dozzle, the Web UI), one card each. */
export default function ServicesPanel({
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
		<Panel
			title="Services"
			action={
				<span className="font-mono text-[11px] text-muted">
					{running}/{services.length} running
				</span>
			}
		>
			<ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(min(100%,18rem),1fr))] gap-2.5 p-2 sm:p-3">
				{services.map((service) => (
					<ServiceCard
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
			</ul>
		</Panel>
	);
}
