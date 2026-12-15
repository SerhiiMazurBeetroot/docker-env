"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { SETTINGS_SECTIONS, settingsHref } from "../../lib/settingsSections";
import DisplayPicker from "../display/DisplayPicker";
import AppShell from "../layout/AppShell";
import PageHeader from "../ui/PageHeader";
import SectionMenu, { SectionLayout } from "../ui/SectionMenu";
import ConsoleSettings from "../console/ConsoleSettings";
import LogSettings from "../logs/LogSettings";
import ThemePicker from "../theme/ThemePicker";
import DiagnosticsCard from "./DiagnosticsCard";
import EnvUpdateCard from "./EnvUpdateCard";
import AlertsCard from "./AlertsCard";
import ShareCard from "./ShareCard";
import GitAccessCard from "./GitAccessCard";
import TelemetryCard from "./TelemetryCard";
import LicenseCard, { ProLocked } from "./LicenseCard";
import { useLicense } from "../../lib/license";
import { proSettingsSections } from "../../lib/pro";
import { useSnapshot } from "../snapshot/SnapshotProvider";

const CARDS = {
	appearance: AppearanceCard,
	console: ConsoleSettings,
	logs: LogSettings,
	diagnostics: DiagnosticsCard,
	alerts: AlertsCard,
	sharing: ShareCard,
	git: GitAccessCard,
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
	// PRO is developer-only for now (the "pro" WIP feature).
	const license = useLicense(Boolean(features?.pro));
	const proActive = license.status === "active";
	const proSection = section.pro ? PRO_SECTIONS.find((item) => item.id === section.id) : null;
	const Card = proSection ? (proActive ? proSection.Card : ProLocked) : CARDS[section.id];
	const core = SETTINGS_SECTIONS.filter((item) => !item.feature || features?.[item.feature] || item.id === section.id);
	const sections = proActive ? [...core, ...PRO_SECTIONS] : core;

	return (
		<AppShell active="settings">
			<main className="w-full max-w-5xl px-4 py-6 sm:px-8">
				<PageHeader eyebrow="Preferences" title="Settings" />

				<div>
					<SectionLayout
						menu={
							<SectionMenu
								label="Settings"
								current={section.id}
								items={sections.map((item) => ({
									id: item.id,
									label: item.pro ? `${item.label} · PRO` : item.label,
									href: settingsHref(item.id),
									dev: Boolean(item.feature || item.pro),
								}))}
							/>
						}
					>
						<div className="max-w-3xl">
							<h3 className="m-0 text-lg font-semibold">{section.label}</h3>
							<p className="m-0 mt-1 text-sm text-muted">{section.hint}</p>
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

function AppearanceCard() {
	return (
		<section className="overflow-hidden rounded-2xl border border-line bg-panel/90">
			<div className="border-b border-line px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-muted">Appearance</div>
			<div className="px-4">
				<ThemePicker />
				<DisplayPicker />
			</div>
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
			<div className="border-b border-line px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-muted">Web UI access</div>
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
