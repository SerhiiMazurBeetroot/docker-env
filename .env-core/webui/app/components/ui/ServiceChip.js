import { serviceKind } from "../../lib/projects";
import { IconExternal, IconPlay, IconStop, Spinner } from "./Icons";

const DOTS = {
	running: "bg-ok animate-pulsedot",
	starting: "bg-accent animate-pulsedot",
	restarting: "bg-warn animate-pulsedot",
	unhealthy: "bg-danger",
	paused: "bg-warn",
	stopped: "bg-muted",
	missing: "bg-muted/70",
};

// One icon button in the chip: 32px on phones, 28px with a mouse.
const CONTROL =
	"inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 disabled:pointer-events-none disabled:text-fg/20 md:h-7 md:w-7";

/*
 * A container on a site's card: its name (opens the log), Dozzle, and Start or Stop,
 * whichever its state allows, so the two never sit side by side.
 */
export default function ServiceChip({
	service,
	name,
	domain,
	running,
	state,
	health,
	status,
	active = false,
	busy = "",
	waiting = false,
	dozzleUrl = "",
	onLogs,
	onStart,
	onStop,
}) {
	const raw = name || service || "";
	const prefix = domain ? `${domain}-` : "";
	const label = prefix && raw.startsWith(prefix) ? raw.slice(prefix.length) : raw;
	const kind = serviceKind({ running, state, health, status });
	const missing = kind === "missing";
	const isBusy = !!busy || waiting;
	const canLogs = typeof onLogs === "function" && !missing;
	const canStart = typeof onStart === "function" && !running && !isBusy;
	const canStop = typeof onStop === "function" && running && !isBusy;
	const title = [label, kind !== "running" ? kind : "", status].filter(Boolean).join(" · ");

	return (
		<span
			className={`inline-flex max-w-full items-center gap-0.5 rounded-lg border pl-2 pr-0.5 py-0.5 ${
				active ? "border-accent bg-accent/10" : "border-line bg-raised"
			} ${kind === "unhealthy" ? "border-danger/40" : ""} ${kind === "restarting" ? "border-warn/40" : ""}`}
		>
			{canLogs ? (
				<button
					type="button"
					title={`Logs: ${title}`}
					onClick={onLogs}
					className="inline-flex h-8 min-w-0 items-center gap-1.5 hover:text-accent md:h-7"
				>
					<span className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOTS[kind] || DOTS.stopped}`} />
					<span className="truncate font-mono text-[11px] text-chip">{label}</span>
					{kind === "unhealthy" || kind === "restarting" || kind === "starting" ? (
						<span className="hidden text-[9px] font-semibold uppercase tracking-wider text-muted sm:inline">
							{kind}
						</span>
					) : null}
				</button>
			) : (
				<span title={title} className="inline-flex min-w-0 items-center gap-1.5">
					<span className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOTS[kind] || DOTS.stopped}`} />
					<span className="truncate font-mono text-[11px] text-chip">{label}</span>
				</span>
			)}
			{isBusy ? (
				<span className={CONTROL}>
					<Spinner className="h-3.5 w-3.5 text-accent" />
				</span>
			) : (
				<span className="ml-1 inline-flex items-center gap-1">
					{dozzleUrl ? (
						<a
							href={dozzleUrl}
							target="_blank"
							rel="noreferrer"
							title={`Open ${label} in Dozzle`}
							aria-label={`Open ${label} in Dozzle`}
							className={`${CONTROL} text-muted hover:bg-accent/15 hover:text-accent`}
						>
							<IconExternal className="h-3.5 w-3.5" />
						</a>
					) : null}
					{running ? (
						<button
							type="button"
							title={`Stop ${label}`}
							aria-label={`Stop ${label}`}
							disabled={!canStop}
							onClick={onStop}
							className={`${CONTROL} text-danger hover:bg-danger/15`}
						>
							<IconStop className="h-3.5 w-3.5" />
						</button>
					) : (
						<button
							type="button"
							title={`Start ${label}`}
							aria-label={`Start ${label}`}
							disabled={!canStart}
							onClick={onStart}
							className={`${CONTROL} text-ok hover:bg-ok/15`}
						>
							<IconPlay className="h-3.5 w-3.5" />
						</button>
					)}
				</span>
			)}
		</span>
	);
}
