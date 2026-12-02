"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import DisplayPicker from "../display/DisplayPicker";
import AppShell from "../layout/AppShell";
import ConsoleSettings from "../console/ConsoleSettings";
import LogSettings from "../logs/LogSettings";
import ThemePicker from "../theme/ThemePicker";
import DiagnosticsCard from "./DiagnosticsCard";
import TelemetryCard from "./TelemetryCard";

export default function SettingsPage() {
	const router = useRouter();

	async function signOut() {
		await fetch("/api/auth/logout", { method: "POST" });
		router.replace("/login");
	}

	return (
		<AppShell active="settings">
			<main className="w-full max-w-3xl px-4 py-8 sm:px-8">
				<p className="m-0 font-mono text-[11px] uppercase tracking-[0.14em] text-muted">docker-env</p>
				<h2 className="m-0 mt-1 font-display text-3xl font-semibold">Settings</h2>
				<p className="mt-2 text-sm text-muted">Appearance, console, log view, diagnostics, and usage statistics.</p>

				<section className="mt-8 overflow-hidden rounded-2xl border border-line bg-panel/90">
					<div className="border-b border-line px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-muted">
						Appearance
					</div>
					<div className="px-4">
						<ThemePicker />
						<DisplayPicker />
					</div>
				</section>

				<div className="mt-8">
					<ConsoleSettings />
				</div>

				<div className="mt-8">
					<LogSettings />
				</div>

				<DiagnosticsCard />

				<TelemetryCard />

				<section className="mt-8 overflow-hidden rounded-2xl border border-line bg-panel/90">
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
			</main>
		</AppShell>
	);
}
