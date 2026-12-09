"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { appendCliLog, readSse, visibleLog } from "../../lib/logs";
import {
	filterProjects,
	filterUnmanaged,
	projectStats,
	projectTypes,
	projectTypeCounts,
	bulkTargets,
	dozzleBaseUrl,
	dozzleContainerUrl,
	readProjectFilter,
	readProjectQuery,
	readProjectTypeFilter,
	writeProjectFilter,
	writeProjectQuery,
	writeProjectTypeFilter,
} from "../../lib/projects";
import { expectFromAction, pendingResolved } from "../../lib/waiting";
import { loadActivity, saveActivity } from "../../lib/database";
import { useSnapshot } from "../snapshot/SnapshotProvider";
import { useConsoleSettings } from "../console/ConsoleSettingsProvider";
import AppShell from "../layout/AppShell";
import ActivityView from "./ActivityView";
import ConsoleDock from "./ConsoleDock";
import CreateProjectModal from "./CreateProjectModal";
import SitePage from "../site/SitePage";
import ImportDialog from "./ImportDialog";
import SiteGrid from "./SiteGrid";
import SummaryStats from "./SummaryStats";
import ProjectToolbar from "./ProjectToolbar";
import SystemView from "./SystemView";
import SetupChecklist from "./SetupChecklist";
import UnmanagedList from "./UnmanagedList";
import { reportError } from "../../lib/reportError";
import { registerCommandRunner, sitePath, takePendingCommand } from "../../lib/commands";
import { IconPlus } from "../ui/Icons";
import PageHeader from "../ui/PageHeader";
import { useConfirm } from "../ui/Dialog";

const VIEWS = {
	sites: { eyebrow: "Local containers", title: "Sites" },
	system: { eyebrow: "Shared services", title: "System" },
	activity: { eyebrow: "Tasks and logs", title: "Activity" },
};

export default function Dashboard() {
	const { projects, system, unmanaged, error, setup, history } = useSnapshot();
	const searchParams = useSearchParams();
	const view = VIEWS[searchParams.get("view")] ? searchParams.get("view") : "sites";
	// /?site=<name>: one site's own page. A view of this component, so the console,
	// tasks and busy states keep going when you move between the page and the grid.
	const site = view === "sites" ? searchParams.get("site") || "" : "";
	const siteTab = searchParams.get("tab") || "";
	const router = useRouter();
	const [tasks, setTasks] = useState([]);
	const { autoOpen } = useConsoleSettings();
	const [busy, setBusy] = useState({});
	const [pending, setPending] = useState({});
	const [log, setLog] = useState("");
	const [query, setQuery] = useState("");
	const [filter, setFilter] = useState("all");
	const [typeFilter, setTypeFilter] = useState([]);
	const [logOpen, setLogOpen] = useState(false);
	const [logLive, setLogLive] = useState(false);
	const [consoleReady, setConsoleReady] = useState(false);
	const [consoleMode, setConsoleMode] = useState("cli");
	const [logEntries, setLogEntries] = useState([]);
	const [logTitle, setLogTitle] = useState("Console");
	const [logContainer, setLogContainer] = useState("");
	const [databaseActivity, setDatabaseActivity] = useState({});

	// Cards call onOpen(domain) for the site page, onOpen(domain, "database") or
	// onOpen(domain, "containers") for that tab.
	function openDetail(domain, focus = "") {
		if (!domain) return;
		router.push(sitePath(domain, focus === "database" || focus === "containers" ? focus : ""));
	}
	// ?new=site and ?new=import (the command palette) open New site or Import as well.
	const [createChosen, setCreateOpen] = useState(false);
	const [importChosen, setImportOpen] = useState(false);
	const [confirm, confirmDialog] = useConfirm();
	const asked = searchParams.get("new");
	const createOpen = createChosen || asked === "site";
	const importOpen = importChosen || asked === "import";
	function closeAsked() {
		if (asked) router.replace("/");
	}
	const logsSource = useRef(null);
	const taskSeq = useRef(0);

	useEffect(() => {
		setFilter(readProjectFilter());
		setQuery(readProjectQuery());
		setTypeFilter(readProjectTypeFilter());
		setDatabaseActivity(loadActivity());
		setConsoleReady(true);
	}, []);

	// Saved only after the load above (consoleReady), so the empty first render never wipes it.
	useEffect(() => {
		if (consoleReady) saveActivity(databaseActivity);
	}, [consoleReady, databaseActivity]);

	useEffect(() => {
		if (!consoleReady) return;
		writeProjectFilter(filter);
		writeProjectQuery(query);
		writeProjectTypeFilter(typeFilter);
	}, [consoleReady, filter, query, typeFilter]);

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
		setCreateOpen(false);
		closeAsked();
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

	// The new site's page opens when the clone is done.
	function runClone(domain, name) {
		return runStream(`/api/projects/${encodeURIComponent(domain)}/clone`, domain, "clone", "clone", [], { name }, ({ ok }) => {
			if (ok) router.push(sitePath(name));
		});
	}

	const SNAPSHOT_LABELS = { create: "snapshot", restore: "restore snapshot", delete: "delete snapshot" };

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

	// The command palette's site actions ("restart wp-test"), run as the buttons would.
	function runFromPalette({ action, domain }) {
		if (["start", "stop", "restart", "rebuild"].includes(action)) return runAction(action, domain);
		if (action === "share") return runShare("start", domain);
		if (action === "stop sharing") return runShare("stop", domain);
		if (action === "snapshot") return runSnapshot("create", domain, { name: "" });
		return null;
	}

	// Registered on every render, so the palette always calls this render's functions.
	useEffect(() => registerCommandRunner(runFromPalette));

	// A command chosen on another page (Settings, Docs) waits until this page opens.
	useEffect(() => {
		const pending = takePendingCommand();
		if (pending) runFromPalette(pending);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	function runSystemAction(action, id) {
		return runStream(`/api/system/${encodeURIComponent(id)}/${action}`, `system:${id}`, action, action);
	}

	function runServiceAction(action, domain, service) {
		return runStream(
			`/api/projects/${encodeURIComponent(domain)}/services/${encodeURIComponent(service)}/${action}`,
			`svc:${domain}:${service}`,
			`${action} ${service}`,
			action,
		);
	}

	const DATABASE_LABELS = { backup: "db backup", import: "db restore", replace: "search-replace" };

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
	const stats = useMemo(() => projectStats(projects), [projects]);
	const types = useMemo(() => projectTypes(projects), [projects]);
	const typeCounts = useMemo(() => projectTypeCounts(projects), [projects]);
	// Only types that still have sites count, so a stale saved choice never hides every card.
	const activeTypes = useMemo(() => typeFilter.filter((type) => types.includes(type)), [typeFilter, types]);
	const outsideGroups = useMemo(() => filterUnmanaged(unmanaged, query), [unmanaged, query]);
	const visible = useMemo(() => filterProjects(projects, query, filter, activeTypes), [projects, query, filter, activeTypes]);

	function toggleType(type) {
		setTypeFilter((current) => {
			const live = current.filter((item) => types.includes(item));
			return live.includes(type) ? live.filter((item) => item !== type) : [...live, type];
		});
	}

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
	const runningTasks = tasks.filter((task) => task.state === "running").length;
	const createBusy = Object.values(busy).includes("create");
	const loading = projects == null;

	return (
		<AppShell active={view} badges={{ activity: runningTasks || null }}>
			<main className="w-full px-4 pb-8 pt-6 sm:px-8">
				{site ? (
					<SitePage
						project={(projects || []).find((item) => item.domain === site)}
						loading={loading}
						busy={busy}
						pending={pending}
						onAction={runAction}
						tab={siteTab}
						// History API, not router.replace: Next.js keeps ?tab= in sync without fetching
						// the page from the server again, so switching tabs is instant.
						onTab={(next) => window.history.replaceState(null, "", sitePath(site, next === "overview" ? "" : next))}
						onVersions={runVersions}
						onHosts={runHosts}
						onLogs={followLogs}
						onServiceAction={runServiceAction}
						onDelete={runDelete}
						onClone={runClone}
						onSnapshot={runSnapshot}
						onShare={runShare}
						onExport={runExport}
						history={history?.sites?.[site]}
						taken={(projects || []).map((item) => item.domain)}
						logContainer={logContainer}
						dozzleBase={dozzleBase}
						database={{
							activity: databaseActivity[site] || [],
							onActivity: changeDatabaseActivity,
							onRun: runDatabase,
							log,
						}}
					/>
				) : null}
				{site ? null : (
					<PageHeader eyebrow={VIEWS[view].eyebrow} title={VIEWS[view].title}>
						{view === "sites" ? (
							<div className="pb-1">
								<SummaryStats projects={projects} history={history} />
							</div>
						) : null}
						{view === "sites" ? (
							<button
								type="button"
								disabled={loading || createBusy}
								onClick={() => setCreateOpen(true)}
								className="ml-auto inline-flex h-9 items-center gap-2 rounded-lg bg-accent px-3.5 text-sm font-semibold text-ink shadow-[0_0_18px_-2px_rgb(var(--accent)/0.6)] transition hover:brightness-110 disabled:opacity-50"
							>
								<IconPlus />
								New site
							</button>
						) : null}
					</PageHeader>
				)}

				{view === "sites" && !site ? (
					<>
						<SetupChecklist setup={setup} loading={loading} busy={busy} onHosts={runHosts} />
						<ProjectToolbar
							stats={stats}
							shown={filter === "unmanaged" ? outsideGroups.length : visible.length}
							unmanaged={unmanaged}
							filter={filter}
							onFilter={setFilter}
							typeCounts={typeCounts}
							activeTypes={activeTypes}
							onToggleType={toggleType}
							onClearTypes={() => setTypeFilter([])}
							query={query}
							onQuery={setQuery}
							loading={loading}
							projects={projects}
							types={types}
							busy={busy.bulk || ""}
							onBulk={runBulk}
						/>
						{filter === "unmanaged" ? (
							<UnmanagedList groups={outsideGroups} total={(unmanaged || []).length} query={query} onShowAll={() => setFilter("all")} />
						) : (
							<SiteGrid
								projects={projects}
								visible={visible}
								error={error}
								history={history}
								busy={busy}
								pending={pending}
								onAction={runAction}
								onLogs={followLogs}
								onServiceAction={runServiceAction}
								onOpen={openDetail}
								onHosts={runHosts}
								onDelete={runDelete}
								onClone={runClone}
								onCreate={() => setCreateOpen(true)}
								logContainer={logContainer}
								dozzleBase={dozzleBase}
							/>
						)}
					</>
				) : null}

				{view === "system" ? (
					<SystemView
						services={system}
						loading={loading}
						setup={setup}
						busy={busy}
						pending={pending}
						onAction={runSystemAction}
						onLogs={followLogs}
						onHosts={runHosts}
						logContainer={logContainer}
						dozzleBase={dozzleBase}
					/>
				) : null}

				{view === "activity" ? <ActivityView tasks={tasks} consoleProps={consoleProps} /> : null}
			</main>

			{view !== "activity" ? <ConsoleDock open={logOpen} onToggle={() => setLogOpen((open) => !open)} consoleProps={consoleProps} /> : null}

			<CreateProjectModal
				open={createOpen}
				onClose={() => {
					setCreateOpen(false);
					closeAsked();
				}}
				onCreate={runCreate}
				onImport={() => {
					setCreateOpen(false);
					closeAsked();
					setImportOpen(true);
				}}
				busy={createBusy}
				existing={(projects || []).map((project) => project.domain)}
			/>
			<ImportDialog
				open={importOpen}
				taken={(projects || []).map((item) => item.domain)}
				onClose={() => {
					setImportOpen(false);
					closeAsked();
				}}
				onImport={runImport}
			/>
			{confirmDialog}
		</AppShell>
	);
}
