"use client";

import { projectHasDatabase } from "../../lib/projects";
import DatabaseTools from "./database/DatabaseTools";
import { useDatabaseInfo } from "./database/useDatabaseInfo";
import { Spinner } from "../ui/Icons";
import SiteContainers from "./SiteContainers";
import SiteServices from "./SiteServices";
import SiteSettings from "./SiteSettings";
import SiteSnapshots from "./SiteSnapshots";
import SiteGit from "./SiteGit";
import SectionMenu, { SectionLayout } from "../ui/SectionMenu";
import CrashAlert from "../alerts/CrashAlert";
import { ShareBanner } from "./SiteShare";
import { SNAPSHOT_TYPES } from "../../lib/snapshots";
import useSiteDetail from "./useSiteDetail";
import { useSiteActions } from "../actions/SiteActionsProvider";
import { BackLink } from "./pageParts";
import SiteHeader from "./SiteHeader";
import SiteOverview from "./SiteOverview";
import SiteSidebar from "./SiteSidebar";
import { useLicense } from "../../lib/license";
import { useSnapshot } from "../snapshot/SnapshotProvider";
import { proSiteTabs } from "../../lib/pro";

/*
 * One site on its own page (/?site=<name>&tab=<tab>): the header with its status and main
 * actions, then tabs. Overview: what the site is made of, versions changeable in place.
 * Database: backups, restore, search and replace, and their activity.
 * Snapshots: the site's files and database saved, to restore later.
 * Git: the site's repository; fetch, pull and push with the saved GitHub/GitLab token.
 * Containers: each service with its state, ports, logs and start/stop; extra services to add.
 * Settings: files, volumes, env key names, the last action, and Delete site.
 * It is a dashboard view, so the console and running tasks carry on when you go back.
 */
const TABS = [
	{ id: "overview", label: "Overview" },
	{
		id: "database",
		label: "Database",
		when: (project) => projectHasDatabase(project),
	},
	{
		id: "snapshots",
		label: "Snapshots",
		when: (project) => SNAPSHOT_TYPES.has(project.type),
	},
	{ id: "git", label: "Git" },
	{ id: "containers", label: "Containers" },
	{ id: "settings", label: "Settings" },
];

// Sections the PRO plugin adds (app/lib/pro.js), in their own group after Settings, with an active license.
const PRO_TABS = proSiteTabs(TABS.map((item) => item.id));

export default function SitePage(props) {
	const { project, loading } = props;
	if (!project) {
		return (
			<div className="grid gap-3">
				<BackLink />
				{loading ? (
					<p className="m-0 flex items-center gap-2 text-sm text-muted">
						<Spinner className="h-4 w-4" /> Loading site…
					</p>
				) : (
					<div className="rounded-2xl border border-dashed border-line bg-panel/60 px-6 py-12 text-center text-muted">
						This site is not in your list.
					</div>
				)}
			</div>
		);
	}

	return <SiteView key={project.domain} {...props} />;
}

function SiteView({ project, tab, onTab, history, taken }) {
	const { busy, pending, run, followLogs: onLogs, logContainer, dozzleBase, database } = useSiteActions();
	const onAction = run.site;
	const onDelete = run.delete;
	const onClone = run.clone;
	const onShare = run.share;
	const onExport = run.export;
	const { detail, error } = useSiteDetail(project.domain);
	// Read once here for the Overview and the sidebar.
	// Read again once the site starts or stops: Stop makes a database backup.
	const { info: databaseInfo } = useDatabaseInfo(project.domain, project.running);
	const { features } = useSnapshot();
	// PRO is developer-only for now (the "pro" WIP feature).
	const license = useLicense(Boolean(features?.pro));
	const allTabs = license.status === "active" && PRO_TABS.length ? [...TABS, ...PRO_TABS] : TABS;
	const tabs = allTabs.filter((item) => !item.when || item.when(project));
	// Group headings only when there is a PRO tab to tell apart.
	const grouped = tabs.some((item) => item.pro);
	const current = tabs.some((item) => item.id === tab) ? tab : "overview";
	const ProTab = tabs.find((item) => item.pro && item.id === current)?.Component;

	return (
		<div className="grid grid-cols-[minmax(0,1fr)] gap-5">
			<SiteHeader
				project={project}
				busy={busy}
				pending={pending}
				onAction={onAction}
				onClone={onClone}
				onShare={onShare}
				onExport={onExport}
				onTab={onTab}
				onDelete={onDelete}
				taken={taken}
			/>
			<CrashAlert banner project={project} onLogs={onLogs} />
			<ShareBanner project={project} busy={busy[project.domain]} onShare={onShare} />
			<SectionLayout
				menu={
					<SectionMenu
						label="Site sections"
						wrap
						current={current}
						items={tabs.map((item) => ({
							id: item.id,
							label: item.label,
							group: grouped ? (item.pro ? "PRO" : "Site") : "",
							onClick: () => onTab(item.id),
							count:
								item.id === "containers" && project.services?.length
									? `${project.services.filter((service) => service.running).length}/${project.services.length}`
									: "",
						}))}
					/>
				}
			>
				<div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
					<div className="min-w-0">
						{current === "overview" ? (
							<SiteOverview
								project={project}
								detail={detail}
								database={databaseInfo}
								busy={busy}
								onVersions={run.versions}
								onHosts={run.hosts}
								onTab={onTab}
							/>
						) : null}
						{current === "database" ? (
							<DatabaseTools
								domain={project.domain}
								activity={database.activity[project.domain] || []}
								onActivity={database.onActivity}
								onRun={run.database}
								log={database.log}
							/>
						) : null}
						{current === "snapshots" ? <SiteSnapshots project={project} busy={busy} onRun={run.snapshot} /> : null}
						{current === "git" ? <SiteGit project={project} busy={busy} onRun={run.git} /> : null}
						{current === "containers" ? (
							<div className="grid grid-cols-[minmax(0,1fr)] gap-5">
								<SiteContainers
									project={project}
									detail={detail}
									busy={busy}
									pending={pending}
									logContainer={logContainer}
									dozzleBase={dozzleBase}
									onLogs={onLogs}
									onServiceAction={run.service}
								/>
								<SiteServices project={project} />
							</div>
						) : null}
						{ProTab ? <ProTab project={project} busy={busy} /> : null}
						{current === "settings" ? (
							<SiteSettings
								project={project}
								detail={detail}
								error={error}
								deleting={busy[project.domain] === "delete"}
								onDelete={onDelete}
							/>
						) : null}
					</div>
					{/* Beside every section on wide screens; on narrower ones only under the Overview. */}
					<SiteSidebar
						database={databaseInfo}
						project={project}
						history={history}
						current={current}
						onTab={onTab}
						className={current === "overview" ? "" : "hidden xl:grid"}
					/>
				</div>
			</SectionLayout>
		</div>
	);
}
