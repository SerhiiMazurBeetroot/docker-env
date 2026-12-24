"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { appendCliLog, readSse, visibleLog } from "../../lib/logs";
import { bulkTargets, dozzleBaseUrl, dozzleContainerUrl } from "../../lib/projects";
import { expectFromAction, pendingResolved } from "../../lib/waiting";
import { loadActivity, saveActivity } from "../../lib/database";
import { reportError } from "../../lib/reportError";
import { registerCommandRunner, sitePath, takePendingCommand } from "../../lib/commands";
import { useSnapshot } from "../snapshot/SnapshotProvider";
import { useConsoleSettings } from "../console/ConsoleSettingsProvider";
import { useConfirm } from "../ui/Dialog";

/*
 * Everything the Web UI runs on sites and services, for the Dashboard page and what it
 * shows (the site grid, a site's page, System). Kept in one place so the console, the
 * task list and each card's busy state go on while you move between those views:
 *
 *   const { busy, pending, run, followLogs } = useSiteActions();
 *   run.site("restart", "blog");   run.share("start", "blog");   run.snapshot("create", "blog", { name: "" });
 *
 * busy[key] is the label of what runs on it ("restart"); pending[key] waits for the
 * status the action should reach. Keys are a site's domain, "system:<id>",
 * "svc:<domain>:<service>", "hosts:<domain>" or "bulk".
 *
 * It also runs the command palette's site actions, and one handed over by another page.
 */

const SiteActionsContext = createContext(null);

export function useSiteActions() {
	const value = useContext(SiteActionsContext);
	if (!value) throw new Error("useSiteActions needs a SiteActionsProvider above it");
	return value;
}

const SNAPSHOT_LABELS = { create: "snapshot", restore: "restore snapshot", delete: "delete snapshot" };
const DATABASE_LABELS = { backup: "db backup", import: "db restore", replace: "search-replace" };
const GIT_LABELS = { fetch: "git fetch", pull: "git pull", push: "git push" };

export function SiteActionsProvider({ children }) {
	const { projects, system } = useSnapshot();
	const searchParams = useSearchParams();
	const site = searchParams.get("site") || "";
	const router = useRouter();
	const { autoOpen } = useConsoleSettings();
	const [confirm, confirmDialog] = useConfirm();
	const [tasks, setTasks] = useState([]);
	const [busy, setBusy] = useState({});
	const [pending, setPending] = useState({});
	const [log, setLog] = useState("");
	const [logOpen, setLogOpen] = useState(false);
	const [logLive, setLogLive] = useState(false);
	const [consoleMode, setConsoleMode] = useState("cli");
	const [logEntries, setLogEntries] = useState([]);
	const [logTitle, setLogTitle] = useState("Console");
	const [logContainer, setLogContainer] = useState("");
	const [databaseActivity, setDatabaseActivity] = useState({});
	const [activityLoaded, setActivityLoaded] = useState(false);
	const logsSource = useRef(null);
	const taskSeq = useRef(0);

	useEffect(() => {
		setDatabaseActivity(loadActivity());
		setActivityLoaded(true);
	}, []);

	// Saved only after the load above, so the empty first render never wipes it.
	useEffect(() => {
		if (activityLoaded) saveActivity(databaseActivity);
	}, [activityLoaded, databaseActivity]);

	useEffect(() => {
		return () => {
			logsSource.current?.close();
		};
	}, []);

	function stopLogs() {
		logsSource.current?.close();
		logsSource.current = null;
		setLogLive(false);
	}

	function followLogs(container, label) {
		if (!container) return;
		stopLogs();
		setConsoleMode("logs");
		setLogEntries([]);
		setLog("");
		setLogTitle(label || container);
		setLogContainer(container);
		setLogOpen(true);
		setLogLive(true);

		const source = new EventSource(`/api/containers/${encodeURIComponent(container)}/logs`);
		logsSource.current = source;

		source.addEventListener("entry", (event) => {
			try {
				const entry = JSON.parse(event.data);
				setLogEntries((current) => {
					const base = current.length > 1800 ? current.slice(-1400) : current;
					return [...base, entry];
				});
			} catch (err) {
				// ignore a bad chunk
			}
		});

		source.addEventListener("fail", (event) => {
			try {
				const payload = JSON.parse(event.data);
				setLogEntries((current) => [...current, { ts: "", level: "error", message: payload.error || "Log stream failed", fields: [] }]);
			} catch (err) {
				// ignore
			}
			setLogLive(false);
		});

		source.addEventListener("done", () => {
			setLogLive(false);
			source.close();
			if (logsSource.current === source) logsSource.current = null;
		});

		source.onerror = () => {
			if (source.readyState === EventSource.CLOSED) {
				setLogLive(false);
			}
		};
	}

	useEffect(() => {
		setPending((current) => {
			const next = { ...current };
			for (const [key, expect] of Object.entries(current)) {
				if (pendingResolved(key, expect, projects, system)) {
					delete next[key];
				}
			}
			return next;
		});
	}, [projects, system]);

	useEffect(() => {
		const keys = Object.keys(pending);
		if (!keys.length) return undefined;
		const timer = setTimeout(() => {
			setPending({});
		}, 90000);
		return () => clearTimeout(timer);
	}, [pending]);

	// onFinish({ ok, log }) gets the run's own output, whatever the console shows later.
	async function runStream(path, key, label, action, pendingKeys = [], body = null, onFinish = null) {
		const expect = expectFromAction(action);
		let succeeded = false;
		let runLog = "";
		const waitKeys = pendingKeys.length ? pendingKeys : [key];
		stopLogs();
		setConsoleMode("cli");
		setLogContainer("");
		setLogTitle("Console");
		setBusy((current) => ({ ...current, [key]: label }));
		taskSeq.current += 1;
		const taskId = taskSeq.current;
		const target = String(key)
			.replace(/^(system|hosts|svc):/, "")
			.replace(/:/g, " · ");
		setTasks((current) => [{ id: taskId, label, target, state: "running", started: Date.now() }, ...current].slice(0, 50));
		if (expect) {
			setPending((current) => {
				const next = { ...current };
				for (const waitKey of waitKeys) next[waitKey] = expect;
				return next;
			});
		}
		if (autoOpen) setLogOpen(true);
		setLogLive(true);
		setLog(`${label}…\n`);
		try {
			const response = await fetch(path, {
				method: "POST",
				headers: body ? { "Content-Type": "application/json" } : undefined,
				body: body ? JSON.stringify(body) : undefined,
			});
			const contentType = response.headers.get("content-type") || "";
			if (!contentType.includes("text/event-stream")) {
				// A JSON error from the route, or an HTML page (a missing route, a proxy error).
				const data = contentType.includes("application/json")
					? await response.json()
					: {
							ok: false,
							error: `The Web UI answered ${response.status} ${response.statusText || ""}`.trim() + " instead of running the action.",
						};
				runLog = visibleLog(data.log || data.error || "");
				setLog(runLog);
				succeeded = !!data.ok;
				return succeeded;
			}
			await readSse(response, (event) => {
				if (event.type === "log") {
					if (autoOpen) setLogOpen(true);
					runLog = appendCliLog(runLog, event.text);
					setLog((current) => appendCliLog(current, event.text));
					return;
				}
				if (event.type === "done") {
					succeeded = !!event.ok;
					if (event.log) {
						runLog = visibleLog(event.log);
						setLog(runLog);
					} else if (event.error) {
						runLog = appendCliLog(runLog, `\n${event.error}`);
						setLog((current) => appendCliLog(current, `\n${event.error}`));
					}
				}
			});
		} catch (err) {
			runLog = appendCliLog(runLog, `\n${err.message}`);
			setLog((current) => appendCliLog(current, `\n${err.message}`));
			reportError({
				source: "browser",
				action: label,
				target: key,
				message: err.message || "Request failed",
			});
		} finally {
			setTasks((current) =>
				current.map((task) => (task.id === taskId ? { ...task, state: succeeded ? "ok" : "failed", ended: Date.now() } : task)),
			);
			setLogLive(false);
			setBusy((current) => {
				const next = { ...current };
				delete next[key];
				return next;
			});
			if (!succeeded && expect) {
				setPending((current) => {
					const next = { ...current };
					for (const waitKey of waitKeys) delete next[waitKey];
					return next;
				});
			}
			onFinish?.({ ok: succeeded, log: runLog });
		}
		return succeeded;
	}

	function runAction(action, domain) {
		return runStream(`/api/projects/${encodeURIComponent(domain)}/${action}`, domain, action, action);
	}

	function runCreate({ type, domain, options }) {
		return runStream("/api/projects", domain, "create", "create", [domain], {
			type,
			domain,
			options,
		});
	}

	async function runDelete(domain) {
		if (!domain) return;
		const ok = await confirm({
			title: `Delete ${domain}?`,
			message: [
				"Stops its containers, then removes the site's files and its record. Its images and volumes are removed too.",
				"Snapshots and exports are kept. This can not be undone.",
			],
			confirmLabel: "Delete site",
			danger: true,
		});
		if (!ok) return;
		if (site === domain) router.push("/");
		return runAction("delete", domain);
	}

	// Shows as a rebuild on the card while it runs.
	function runVersions(domain, changes) {
		return runStream(`/api/projects/${encodeURIComponent(domain)}/versions`, domain, "versions", "rebuild", [domain], { changes });
	}

	// Site page → Overview → Xdebug. The first "on" builds the image: then the card shows
	// a rebuild. onFinish reads the state again.
	function runXdebug(domain, state, { rebuild = false, onFinish = null } = {}) {
		return runStream(
			`/api/projects/${encodeURIComponent(domain)}/xdebug`,
			domain,
			state === "on" ? "xdebug on" : "xdebug off",
			rebuild ? "rebuild" : "xdebug",
			[domain],
			{ state },
			onFinish,
		);
	}

	// Site page → Settings → CPU and memory limits. onFinish reads them again.
	function runLimits(domain, changes, onFinish) {
		return runStream(`/api/projects/${encodeURIComponent(domain)}/limits`, domain, "limits", "limits", [], changes, onFinish);
	}

	// Site page → Containers → Extra services. onFinish reads them again.
	function runExtraService(domain, service, on, onFinish) {
		return runStream(
			`/api/projects/${encodeURIComponent(domain)}/services`,
			domain,
			`${service} ${on ? "on" : "off"}`,
			"services",
			[],
			{ service, on },
			onFinish,
		);
	}

	// The new site's page opens when the clone is done.
	function runClone(domain, name) {
		return runStream(`/api/projects/${encodeURIComponent(domain)}/clone`, domain, "clone", "clone", [], { name }, ({ ok }) => {
			if (ok) router.push(sitePath(name));
		});
	}

	// Site page → Snapshots. onFinish reloads the tab's list.
	function runSnapshot(action, domain, body, onFinish) {
		return runStream(
			`/api/projects/${encodeURIComponent(domain)}/snapshots/${action}`,
			domain,
			SNAPSHOT_LABELS[action] || "snapshot",
			`snapshot-${action}`,
			[],
			body || {},
			onFinish,
		);
	}

	// Site page → Git: fetch, pull, push. onFinish reads the repository again.
	function runGit(action, domain, onFinish) {
		return runStream(
			`/api/projects/${encodeURIComponent(domain)}/git/${action}`,
			domain,
			GIT_LABELS[action] || `git ${action}`,
			`git-${action}`,
			[],
			null,
			onFinish,
		);
	}

	// Site page → ⋯ → Export. onFinish reloads the dialog's list of exports.
	function runExport(domain, onFinish) {
		return runStream(`/api/projects/${encodeURIComponent(domain)}/export`, domain, "export", "export", [], {}, onFinish);
	}

	// New site → Import from a file, after the upload. Shows on a "creating" card, like
	// New site, and the new site's page opens when it is done.
	function runImport({ file, name }) {
		return runStream("/api/imports", name, "import", "create", [name], { file, name }, ({ ok }) => {
			if (ok) router.push(sitePath(name));
		});
	}

	// Site page → Share / Stop sharing.
	function runShare(action, domain) {
		return runStream(
			`/api/projects/${encodeURIComponent(domain)}/share/${action}`,
			domain,
			action === "stop" ? "stop sharing" : "share",
			`share-${action}`,
		);
	}

	// One of the site's own commands, from its .docker-env.yml (⌘K).
	function runCommand(domain, name) {
		return runStream(`/api/projects/${encodeURIComponent(domain)}/commands`, domain, `run ${name}`, "command", [], { name });
	}

	// The command palette's site actions ("restart wp-test"), run as the buttons would.
	function runFromPalette({ action, domain, name }) {
		if (["start", "stop", "restart", "rebuild", "install"].includes(action)) return runAction(action, domain);
		if (action === "share") return runShare("start", domain);
		if (action === "stop sharing") return runShare("stop", domain);
		if (action === "snapshot") return runSnapshot("create", domain, { name: "" });
		if (action === "command") return runCommand(domain, name);
		return null;
	}

	// Registered on every render, so the palette always calls this render's functions.
	const latestRunner = useRef(null);
	useEffect(() => {
		latestRunner.current = runFromPalette;
		return registerCommandRunner(runFromPalette);
	});

	// A command chosen on another page (Settings, Docs) waits until this page opens.
	// Runs after the effect above, so latestRunner is set.
	useEffect(() => {
		const waiting = takePendingCommand();
		if (waiting) latestRunner.current?.(waiting);
	}, []);

	function runSystemAction(action, id) {
		return runStream(`/api/system/${encodeURIComponent(id)}/${action}`, `system:${id}`, action, action);
	}

	// Its own busy key, so the Nginx row does not show as stopping or starting meanwhile.
	function runClearNginxLogs() {
		return runStream("/api/system/nginx/clear-logs", "system:nginx-logs", "clear logs", "clear-logs");
	}

	// Clear backups: "deleted" (sites no longer in the list) or "all" (database_backups_clear.sh).
	function runClearBackups(scope) {
		return runStream(`/api/system/backups/clear-${scope}`, "system:backups", "clear backups", `clear-${scope}`);
	}

	function runServiceAction(action, domain, service) {
		return runStream(
			`/api/projects/${encodeURIComponent(domain)}/services/${encodeURIComponent(service)}/${action}`,
			`svc:${domain}:${service}`,
			`${action} ${service}`,
			action,
		);
	}

	function runDatabase(action, domain, body, onFinish) {
		return runStream(
			`/api/projects/${encodeURIComponent(domain)}/database/${action}`,
			domain,
			DATABASE_LABELS[action] || `db ${action}`,
			`db-${action}`,
			[],
			body || {},
			onFinish,
		);
	}

	// Database task history per site. It lives here so leaving the site page keeps it,
	// and a restore that ends while you are elsewhere still records its result.
	function changeDatabaseActivity(domain, change) {
		setDatabaseActivity((current) => ({ ...current, [domain]: change(current[domain] || []) }));
	}

	function runHosts(action, domain) {
		const label = action === "rem" ? "remove extras" : "add extras";
		return runStream(`/api/projects/${encodeURIComponent(domain)}/hosts/${action}`, `hosts:${domain}`, label, "hosts");
	}

	async function runBulk(action, scope) {
		const targets = bulkTargets(projects, action, scope);
		if (!targets.length) {
			stopLogs();
			setConsoleMode("cli");
			setLogTitle("Console");
			if (autoOpen) setLogOpen(true);
			setLog(`No projects to ${action} (${scope}).\n`);
			return;
		}
		if (action === "stop") {
			const names = targets.map((item) => item.domain).join(", ");
			const ok = await confirm({
				title: `Stop ${targets.length} running site${targets.length === 1 ? "" : "s"}?`,
				message: [names, `Stops every running site in “${scope}”. Their databases are backed up first.`],
				confirmLabel: "Stop sites",
			});
			if (!ok) return;
		}
		const label = action === "stop" ? `stop ${scope}` : `start ${scope}`;
		return runStream(
			`/api/bulk/${encodeURIComponent(action)}?scope=${encodeURIComponent(scope)}`,
			"bulk",
			label,
			action,
			targets.map((item) => item.domain),
		);
	}

	const dozzleBase = useMemo(() => dozzleBaseUrl(system), [system]);

	const consoleProps = {
		mode: consoleMode,
		log,
		entries: logEntries,
		title: logTitle,
		logLive,
		onStop: stopLogs,
		dozzleUrl: consoleMode === "logs" && logContainer ? dozzleContainerUrl(logContainer, dozzleBase) : "",
		onClear: () => {
			setLog("");
			setLogEntries([]);
		},
	};

	const value = {
		busy,
		pending,
		tasks,
		logContainer,
		dozzleBase,
		followLogs,
		console: { props: consoleProps, open: logOpen, toggle: () => setLogOpen((open) => !open) },
		database: { activity: databaseActivity, onActivity: changeDatabaseActivity, log },
		run: {
			site: runAction,
			create: runCreate,
			delete: runDelete,
			versions: runVersions,
			xdebug: runXdebug,
			limits: runLimits,
			extraService: runExtraService,
			clone: runClone,
			snapshot: runSnapshot,
			git: runGit,
			export: runExport,
			import: runImport,
			share: runShare,
			system: runSystemAction,
			clearNginxLogs: runClearNginxLogs,
			clearBackups: runClearBackups,
			service: runServiceAction,
			database: runDatabase,
			hosts: runHosts,
			bulk: runBulk,
		},
	};

	return (
		<SiteActionsContext.Provider value={value}>
			{children}
			{confirmDialog}
		</SiteActionsContext.Provider>
	);
}
