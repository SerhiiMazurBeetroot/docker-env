"use client";

import { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
	filterProjects,
	filterUnmanaged,
	projectStats,
	projectTypes,
	projectTypeCounts,
	readProjectFilter,
	readProjectQuery,
	readProjectTypeFilter,
	writeProjectFilter,
	writeProjectQuery,
	writeProjectTypeFilter,
} from "../../lib/projects";
import { createStoredValue } from "../../lib/storedValue";
import { useSnapshot } from "../snapshot/SnapshotProvider";
import { SiteActionsProvider, useSiteActions } from "../actions/SiteActionsProvider";
import AppShell, { PageMain } from "../layout/AppShell";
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
import { sitePath } from "../../lib/commands";
import { IconPlus } from "../ui/Icons";
import PageHeader from "../ui/PageHeader";

const VIEWS = {
	sites: { eyebrow: "Local containers", title: "Sites" },
	system: { eyebrow: "Shared services", title: "System" },
};

// The grid's filters, kept between visits.
const storedFilter = createStoredValue({ read: readProjectFilter, write: writeProjectFilter, fallback: "all" });
const storedQuery = createStoredValue({ read: readProjectQuery, write: writeProjectQuery, fallback: "" });
const storedTypes = createStoredValue({ read: readProjectTypeFilter, write: writeProjectTypeFilter, fallback: [] });

// The actions live in SiteActionsProvider, so the console, tasks and busy states keep going
// when you move between the grid, a site's page and System.
export default function Dashboard() {
	return (
		<SiteActionsProvider>
			<DashboardView />
		</SiteActionsProvider>
	);
}

function DashboardView() {
	const { projects, system, unmanaged, error, setup, history } = useSnapshot();
	const { busy, tasks, run, console: dock } = useSiteActions();
	const searchParams = useSearchParams();
	const view = VIEWS[searchParams.get("view")] ? searchParams.get("view") : "sites";
	// /?site=<name>: one site's own page.
	const site = view === "sites" ? searchParams.get("site") || "" : "";
	const siteTab = searchParams.get("tab") || "";
	const router = useRouter();
	const filter = storedFilter.use();
	const query = storedQuery.use();
	const typeFilter = storedTypes.use();
	const setFilter = storedFilter.set;
	const setQuery = storedQuery.set;

	// Cards call onOpen(domain) for the site page, onOpen(domain, "database") or
	// onOpen(domain, "containers") for that tab.
	function openDetail(domain, focus = "") {
		if (!domain) return;
		router.push(sitePath(domain, focus === "database" || focus === "containers" ? focus : ""));
	}
	// ?new=site and ?new=import (the command palette) open New site or Import as well.
	const [createChosen, setCreateOpen] = useState(false);
	const [importChosen, setImportOpen] = useState(false);
	const asked = searchParams.get("new");
	const createOpen = createChosen || asked === "site";
	const importOpen = importChosen || asked === "import";
	function closeAsked() {
		if (asked) router.replace("/");
	}

	const stats = useMemo(() => projectStats(projects), [projects]);
	const types = useMemo(() => projectTypes(projects), [projects]);
	const typeCounts = useMemo(() => projectTypeCounts(projects), [projects]);
	// Only types that still have sites count, so a stale saved choice never hides every card.
	const activeTypes = useMemo(() => typeFilter.filter((type) => types.includes(type)), [typeFilter, types]);
	const outsideGroups = useMemo(() => filterUnmanaged(unmanaged, query), [unmanaged, query]);
	const visible = useMemo(() => filterProjects(projects, query, filter, activeTypes), [projects, query, filter, activeTypes]);

	function toggleType(type) {
		const live = typeFilter.filter((item) => types.includes(item));
		storedTypes.set(live.includes(type) ? live.filter((item) => item !== type) : [...live, type]);
	}

	const runningTasks = tasks.filter((task) => task.state === "running").length;
	const createBusy = Object.values(busy).includes("create");
	const loading = projects == null;

	return (
		<AppShell active={view}>
			{/* Sites and a site's page use the full width; System is a "page" like Settings. */}
			<PageMain width={view === "system" ? "page" : "wide"}>
				{site ? (
					<SitePage
						project={(projects || []).find((item) => item.domain === site)}
						loading={loading}
						tab={siteTab}
						// History API, not router.replace: Next.js keeps ?tab= in sync without fetching
						// the page from the server again, so switching tabs is instant.
						onTab={(next) => window.history.replaceState(null, "", sitePath(site, next === "overview" ? "" : next))}
						history={history?.sites?.[site]}
						taken={(projects || []).map((item) => item.domain)}
					/>
				) : null}
				{/* System draws its own header: its summary needs the Docker numbers it reads. */}
				{site || view === "system" ? null : (
					<PageHeader eyebrow={VIEWS[view].eyebrow} title={VIEWS[view].title}>
						{view === "sites" ? (
							// Under the title until there is room for it beside New site.
							<div className="order-last w-full pb-1 xl:order-none xl:w-auto">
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
						<SetupChecklist setup={setup} loading={loading} />
						<ProjectToolbar
							stats={stats}
							shown={filter === "unmanaged" ? outsideGroups.length : visible.length}
							unmanaged={unmanaged}
							filter={filter}
							onFilter={setFilter}
							typeCounts={typeCounts}
							activeTypes={activeTypes}
							onToggleType={toggleType}
							onClearTypes={() => storedTypes.set([])}
							query={query}
							onQuery={setQuery}
							loading={loading}
							projects={projects}
							types={types}
							busy={busy.bulk || ""}
							onBulk={run.bulk}
						/>
						{filter === "unmanaged" ? (
							<UnmanagedList groups={outsideGroups} total={(unmanaged || []).length} query={query} onShowAll={() => setFilter("all")} />
						) : (
							<SiteGrid
								projects={projects}
								visible={visible}
								error={error}
								history={history}
								onOpen={openDetail}
								onCreate={() => setCreateOpen(true)}
							/>
						)}
					</>
				) : null}

				{view === "system" ? <SystemView services={system} loading={loading} setup={setup} header={VIEWS.system} /> : null}
			</PageMain>

			<ConsoleDock open={dock.open} onToggle={dock.toggle} consoleProps={dock.props} running={runningTasks} />

			<CreateProjectModal
				open={createOpen}
				onClose={() => {
					setCreateOpen(false);
					closeAsked();
				}}
				onCreate={(values) => {
					setCreateOpen(false);
					closeAsked();
					return run.create(values);
				}}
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
				onImport={run.import}
			/>
		</AppShell>
	);
}
