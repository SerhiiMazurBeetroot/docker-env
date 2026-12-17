"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

const INPUT = "h-9 w-full rounded-xl border border-line bg-raised px-3 text-sm outline-none focus:border-accent/50 disabled:opacity-50";

// Settings → Scheduled backups: the same settings as the terminal's Settings → Scheduled
// backups (data/backup-schedule.json). The Web UI server makes the backups.
export default function BackupScheduleCard() {
	const [state, setState] = useState(null);
	const [keepText, setKeepText] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");

	useEffect(() => {
		let cancelled = false;
		fetch("/api/settings/backups")
			.then((response) => response.json())
			.then((body) => {
				if (cancelled) return;
				if (body?.ok) {
					setState(body);
					setKeepText(String(body.keep));
				} else setError(body?.error || "Could not read the setting");
			})
			.catch(() => {
				if (!cancelled) setError("Could not read the setting");
			});
		return () => {
			cancelled = true;
		};
	}, []);

	async function save(patch) {
		setBusy(true);
		setError("");
		try {
			const response = await fetch("/api/settings/backups", {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(patch),
			});
			const body = await response.json();
			if (!response.ok || !body?.ok) throw new Error(body?.error || "Could not save the setting");
			setState(body);
			setKeepText(String(body.keep));
		} catch (err) {
			setError(err.message || "Could not save the setting");
			if (state) setKeepText(String(state.keep));
		} finally {
			setBusy(false);
		}
	}

	function saveKeep() {
		const value = Number(keepText);
		if (!state || value === state.keep) return;
		if (!Number.isInteger(value) || value < 1 || value > state.choices.keepMax) {
			setError(`Enter a number from 1 to ${state.choices.keepMax}.`);
			setKeepText(String(state.keep));
			return;
		}
		save({ keep: value });
	}

	const enabled = state ? state.enabled : true;
	let status = "Checking…";
	if (state) {
		status = state.enabled
			? `On. Each running site's database is backed up every ${state.everyHours} h; the newest ${state.keep} copies are kept.`
			: "Off. Only Stop and Back up now make backups.";
	}

	return (
		<section className="overflow-hidden rounded-2xl border border-line bg-panel/90">
			<div className="flex min-h-[3.25rem] items-start justify-between gap-3 border-b border-line px-4 py-3.5 text-sm font-medium">
				<span className="min-w-0 flex-1">
					<span className="inline-flex items-center gap-2">Back up databases on a schedule</span>
					<span className="mt-0.5 block text-xs font-normal leading-5 text-muted">
						Sites that are running get a copy of their database as{" "}
						<code className="font-mono">dump-&lt;db&gt;-&lt;date&gt;-scheduled.sql</code> in their dump folder. These copies
						are kept apart from the ones Stop and Back up now make, and a database that has not changed gets no new
						file.{" "}
						<Link href="/docs/web-ui#scheduled-backups" className="text-accent underline underline-offset-2 hover:opacity-90">
							How it works
						</Link>
					</span>
				</span>
				<button
					type="button"
					role="switch"
					aria-checked={enabled}
					aria-label="Back up databases on a schedule"
					disabled={!state || busy}
					onClick={() => save({ enabled: !enabled })}
					className={`relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 disabled:opacity-60 ${enabled ? "bg-accent" : "bg-fg/15"}`}
				>
					<span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-[left] ${enabled ? "left-4" : "left-0.5"}`} />
				</button>
			</div>
			<div className="space-y-3 px-4 py-4">
				<p className="m-0 text-sm text-fg">{status}</p>
				<div className="grid gap-3 sm:grid-cols-2">
					<label className="block">
						<span className="mb-1 block font-mono text-[10px] uppercase tracking-[0.12em] text-muted">Every</span>
						<select
							className={`${INPUT} pr-8`}
							value={state ? String(state.everyHours) : ""}
							disabled={!state || busy || !enabled}
							onChange={(event) => save({ everyHours: Number(event.target.value) })}
						>
							{(state?.choices?.everyHours || []).map((hours) => (
								<option key={hours} value={hours}>
									{hours === 1 ? "1 hour" : `${hours} hours`}
								</option>
							))}
						</select>
					</label>
					<label className="block">
						<span className="mb-1 block font-mono text-[10px] uppercase tracking-[0.12em] text-muted">Copies to keep per site</span>
						<input
							type="number"
							inputMode="numeric"
							min={1}
							max={state?.choices?.keepMax || 50}
							className={INPUT}
							value={keepText}
							disabled={!state || busy || !enabled}
							onChange={(event) => setKeepText(event.target.value)}
							onBlur={saveKeep}
							onKeyDown={(event) => {
								if (event.key === "Enter") saveKeep();
							}}
						/>
					</label>
				</div>
				{error ? <p className="m-0 text-sm text-danger">{error}</p> : null}
				<p className="m-0 text-xs text-muted">
					Runs while the Web UI is running. A stopped site is not started for a backup. In the terminal: 1 System →
					Settings → Scheduled backups.
				</p>
			</div>
		</section>
	);
}
