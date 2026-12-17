"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { SETTINGS_SECTIONS, settingsGroup, settingsHref } from "../../lib/settingsSections";
import DisplayPicker, { SidebarPicker } from "../display/DisplayPicker";
import AppShell from "../layout/AppShell";
import PageHeader from "../ui/PageHeader";
import SectionMenu, { SectionLayout } from "../ui/SectionMenu";
import ConsoleSettings from "../console/ConsoleSettings";
import LogSettings from "../logs/LogSettings";
import ThemePicker, { AccentPicker } from "../theme/ThemePicker";
import { GlowToggle, MotionToggle } from "../theme/MotionSettings";
import DiagnosticsCard from "./DiagnosticsCard";
import EnvUpdateCard from "./EnvUpdateCard";
import AlertsCard from "./AlertsCard";
import ShareCard from "./ShareCard";
import GitAccessCard from "./GitAccessCard";
import TelemetryCard from "./TelemetryCard";
import BackupScheduleCard from "./BackupScheduleCard";
import LicenseCard, { ProLocked } from "./LicenseCard";
import { useLicense } from "../../lib/license";
import { proSettingsSections } from "../../lib/pro";
import { useSnapshot } from "../snapshot/SnapshotProvider";
import {
	IconBadge,
	IconBell,
	IconBranch,
	IconBug,
	IconChart,
	IconDatabase,
	IconKey,
	IconLink,
	IconPalette,
	IconRefreshArrow,
	IconTerminal,
} from "../ui/Icons";

const ICONS = {
	appearance: IconPalette,
	console: IconTerminal,
	alerts: IconBell,
	access: IconKey,
	git: IconBranch,
	sharing: IconLink,
	backups: IconDatabase,
	usage: IconChart,
	diagnostics: IconBug,
	updates: IconRefreshArrow,
	license: IconBadge,
};

function sectionIcon(id) {
	const Icon = ICONS[id] || IconBadge;
	return <Icon className="h-4 w-4" />;
}

const CARDS = {
	appearance: AppearanceCard,
	console: ConsoleAndLogsCard,
	diagnostics: DiagnosticsCard,
	alerts: AlertsCard,
	sharing: ShareCard,
	git: GitAccessCard,
	backups: BackupScheduleCard,
	usage: TelemetryCard,
	license: LicenseCard,
	updates: EnvUpdateCard,
	access: AccessCard,
};

/*
 * Settings: a menu of sections (left on wide screens, tabs on phones) and the chosen
 * section's card. Each section is its own page, /settings/<id>, so docs can link to one.
 */
// Sections the PRO plugin adds (app/lib/pro.js): in the menu with an active license.
const PRO_SECTIONS = proSettingsSections(SETTINGS_SECTIONS.map((item) => item.id));

export default function SettingsPage({ section }) {
	const { features } = useSnapshot();
	// The License section can be open without PRO: developer mode waiting for its license.
	const license = useLicense(Boolean(features?.license));
	const proActive = Boolean(features?.pro) && license.status === "active";
	const proSection = section.pro ? PRO_SECTIONS.find((item) => item.id === section.id) : null;
	const Card = proSection ? (proActive ? proSection.Card : ProLocked) : CARDS[section.id];
	const core = SETTINGS_SECTIONS.filter((item) => !item.feature || features?.[item.feature] || item.id === section.id);
	const sections = proActive ? [...core, ...PRO_SECTIONS] : core;
	const group = settingsGroup(section.group);

	return (
		<AppShell active="settings">
			<main className="w-full max-w-5xl px-4 py-6 sm:px-8">
				<PageHeader eyebrow="Preferences" title="Settings" />

				<div>
					<SectionLayout
						wide
						menu={
							<SectionMenu
								label="Settings"
								current={section.id}
								items={sections.map((item) => ({
									id: item.id,
									label: item.label,
									icon: sectionIcon(item.id),
									href: settingsHref(item.id),
									dev: Boolean(item.feature || item.pro),
									group: item.pro ? "PRO" : settingsGroup(item.group)?.label || "",
								}))}
							/>
						}
					>
						<div className="max-w-3xl">
							<p className="m-0 mb-1 font-mono text-[10px] uppercase tracking-[0.12em] text-muted">
								{section.pro ? "PRO" : group?.label || "Settings"}
							</p>
							<h3 className="m-0 flex items-center gap-2 text-lg font-semibold">
								<span className="text-accent">{sectionIcon(section.id)}</span>
								{section.label}
							</h3>
							<p className="m-0 mt-1 text-sm text-muted">{section.hint}</p>
							{group?.note ? (
								<p className="m-0 mt-2 inline-flex rounded-lg border border-line bg-raised px-2.5 py-1 text-xs text-muted">{group.note}</p>
							) : null}
							<div className="mt-5">
								{Card ? <Card /> : null}
							</div>
						</div>
					</SectionLayout>
				</div>
			</main>
		</AppShell>
	);
}

// Console and Logs share one section: both are about the output panel.
function ConsoleAndLogsCard() {
	return (
		<div className="grid gap-5">
			<ConsoleSettings />
			<LogSettings />
		</div>
	);
}

// Appearance: one card per part (colours, layout, motion), like Console and logs.
function AppearanceCard() {
	return (
		<div className="grid gap-5">
			<AppearanceGroup title="Colours">
				<ThemePicker />
				<AccentPicker />
			</AppearanceGroup>
			<AppearanceGroup title="Layout">
				<DisplayPicker />
				<SidebarPicker />
			</AppearanceGroup>
			<AppearanceGroup title="Motion and effects">
				<MotionToggle />
				<GlowToggle />
			</AppearanceGroup>
		</div>
	);
}

function AppearanceGroup({ title, children }) {
	return (
		<section aria-label={title} className="overflow-hidden rounded-2xl border border-line bg-panel/90">
			<div className="border-b border-line px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-muted">{title}</div>
			<div className="divide-y divide-line px-4">{children}</div>
		</section>
	);
}

function AccessCard() {
	const router = useRouter();

	async function signOut() {
		await fetch("/api/auth/logout", { method: "POST" });
		router.replace("/login");
	}

	return (
		<section className="overflow-hidden rounded-2xl border border-line bg-panel/90">
			<div className="space-y-3 px-4 py-4 text-sm text-muted">
				<p className="m-0 text-fg/80">
					API and dashboard actions use the same sign-in token. Get it from{" "}
					<span className="font-medium text-fg">System → Web UI → Show sign-in token</span> in the CLI, or see the{" "}
					<Link href="/docs/web-ui#sign-in" className="text-accent underline underline-offset-2 hover:opacity-90">
						sign-in guide
					</Link>
					.
				</p>
				<button
					type="button"
					onClick={signOut}
					className="rounded-lg border border-line px-3 py-2 text-sm font-medium text-fg hover:bg-raised/80"
				>
					Sign out
				</button>
			</div>
		</section>
	);
}
