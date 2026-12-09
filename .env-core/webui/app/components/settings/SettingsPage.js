"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { SETTINGS_SECTIONS, settingsHref } from "../../lib/settingsSections";
import DisplayPicker from "../display/DisplayPicker";
import AppShell from "../layout/AppShell";
import ConsoleSettings from "../console/ConsoleSettings";
import LogSettings from "../logs/LogSettings";
import ThemePicker from "../theme/ThemePicker";
import DiagnosticsCard from "./DiagnosticsCard";
import EnvUpdateCard from "./EnvUpdateCard";
import ShareCard from "./ShareCard";
import TelemetryCard from "./TelemetryCard";

const CARDS = {
	appearance: AppearanceCard,
	console: ConsoleSettings,
	logs: LogSettings,
	diagnostics: DiagnosticsCard,
	sharing: ShareCard,
	usage: TelemetryCard,
	updates: EnvUpdateCard,
	access: AccessCard,
};

/*
 * Settings: a menu of sections (left on wide screens, tabs on phones) and the chosen
 * section's card. Each section is its own page, /settings/<id>, so docs can link to one.
 */
export default function SettingsPage({ section }) {
	const Card = CARDS[section.id];

	return (
		<AppShell active="settings">
			<main className="w-full max-w-5xl px-4 py-6 sm:px-8">
				<p className="m-0 font-mono text-[11px] uppercase tracking-[0.14em] text-muted">docker-env</p>
				<h2 className="m-0 mt-1 font-display text-3xl font-semibold">Settings</h2>

				<div className="mt-6 md:grid md:grid-cols-[11rem_minmax(0,1fr)] md:items-start md:gap-8">
					<SettingsMenu current={section.id} />
					<div className="min-w-0 max-w-3xl">
						<h3 className="m-0 text-lg font-semibold">{section.label}</h3>
						<p className="m-0 mt-1 text-sm text-muted">{section.hint}</p>
						<div className="mt-5">
							<Card />
						</div>
					</div>
				</div>
			</main>
		</AppShell>
	);
}

function SettingsMenu({ current }) {
	return (
		<nav
			aria-label="Settings"
			className="-mx-4 mb-6 flex gap-1 overflow-x-auto border-b border-line px-4 pb-2 md:sticky md:top-6 md:mx-0 md:mb-0 md:flex-col md:overflow-visible md:border-b-0 md:px-0 md:pb-0"
		>
			{SETTINGS_SECTIONS.map((item) => {
				const active = item.id === current;
				return (
					<Link
						key={item.id}
						href={settingsHref(item.id)}
						aria-current={active ? "page" : undefined}
						className={`shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-sm transition md:py-2 ${
							active ? "bg-fg/[0.07] font-semibold text-fg" : "text-muted hover:bg-fg/5 hover:text-fg"
						}`}
					>
						{item.label}
					</Link>
				);
			})}
		</nav>
	);
}

function AppearanceCard() {
	return (
		<section className="overflow-hidden rounded-2xl border border-line bg-panel/90">
			<div className="border-b border-line px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-muted">
				Appearance
			</div>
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
			<div className="border-b border-line px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-muted">
				Web UI access
			</div>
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
