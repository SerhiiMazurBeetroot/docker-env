"use client";

import { useAppearance } from "./AppearanceProvider";
import { useTheme } from "./ThemeProvider";

function PreviewLines({ tone }) {
	const bar = tone === "dark" ? "bg-white/25" : "bg-slate-400/50";
	const accent = tone === "dark" ? "bg-sky-300" : "bg-indigo-500";
	return (
		<span className="flex flex-1 flex-col gap-1 p-2">
			<span className={`h-1 w-3/4 rounded-full ${bar}`} />
			<span className={`h-1 w-1/2 rounded-full ${accent}`} />
			<span className={`h-1 w-full rounded-full ${bar}`} />
		</span>
	);
}

function ThemeCard({ option, label, selected, onSelect, children }) {
	return (
		<button
			type="button"
			aria-pressed={selected}
			onClick={() => onSelect(option)}
			className="flex flex-col items-center gap-1.5"
		>
			<span
				className={`flex h-12 w-20 overflow-hidden rounded-md border border-line transition ${
					selected ? "outline outline-2 outline-offset-2 outline-accent" : ""
				}`}
			>
				{children}
			</span>
			<span className={`text-xs ${selected ? "font-medium text-fg" : "font-normal text-muted"}`}>
				{label}
			</span>
		</button>
	);
}

export default function ThemePicker() {
	const { preference, setPreference } = useTheme();

	return (
		<div className="flex min-h-[3.25rem] flex-col gap-3 py-3.5 text-sm font-medium sm:flex-row sm:items-start sm:justify-between">
			<span className="min-w-0 flex-1">
				<span className="inline-flex items-center gap-2">Theme</span>
			</span>
			<span className="flex shrink-0 items-center gap-2">
				<div className="flex flex-wrap gap-3 sm:justify-end">
					<ThemeCard option="neon" label="Neon" selected={preference === "neon"} onSelect={setPreference}>
						<span className="flex flex-1 flex-col gap-1 bg-[#212946] p-2">
							<span className="h-1 w-3/4 rounded-full bg-[#08f7fe] shadow-[0_0_6px_#08f7fe]" />
							<span className="h-1 w-1/2 rounded-full bg-[#fe53bb] shadow-[0_0_6px_#fe53bb]" />
							<span className="h-1 w-full rounded-full bg-white/20" />
						</span>
					</ThemeCard>
					<ThemeCard option="light" label="Light" selected={preference === "light"} onSelect={setPreference}>
						<span className="flex flex-1 bg-[#f7f8fb]">
							<PreviewLines tone="light" />
						</span>
					</ThemeCard>
					<ThemeCard option="dark" label="Dark" selected={preference === "dark"} onSelect={setPreference}>
						<span className="flex flex-1 bg-[#10151f]">
							<PreviewLines tone="dark" />
						</span>
					</ThemeCard>
					<ThemeCard option="auto" label="Auto" selected={preference === "auto"} onSelect={setPreference}>
						<span className="flex flex-1 bg-[#f7f8fb]">
							<PreviewLines tone="light" />
						</span>
						<span className="flex flex-1 bg-[#10151f]">
							<PreviewLines tone="dark" />
						</span>
					</ThemeCard>
				</div>
			</span>
		</div>
	);
}

// Accent swatches: the shade each choice has in the theme in use (as in globals.css).
// "Default" is the theme's own accent.
const ACCENTS = [
	{ option: "theme", label: "Default", neon: "#08f7fe", dark: "#8aa4ff", light: "#3d5fd0" },
	{ option: "cyan", label: "Cyan", neon: "#08f7fe", dark: "#22d3ee", light: "#0e7490" },
	{ option: "blue", label: "Blue", neon: "#60a5fa", dark: "#60a5fa", light: "#2563eb" },
	{ option: "violet", label: "Violet", neon: "#c084fc", dark: "#a78bfa", light: "#7c3aed" },
];

export function AccentPicker() {
	const { theme } = useTheme();
	const { accent, setAppearance } = useAppearance();

	return (
		<div className="flex min-h-[3.25rem] flex-col gap-3 py-3.5 text-sm font-medium sm:flex-row sm:items-start sm:justify-between">
			<span className="min-w-0 flex-1">
				<span className="inline-flex items-center gap-2">Accent colour</span>
				<span className="mt-0.5 block text-xs font-normal text-muted">
					Links, the main buttons, focus and selection. Status colours (running, busy, failed) stay as they are.
				</span>
			</span>
			<span className="flex shrink-0 flex-wrap gap-3 sm:justify-end">
				{ACCENTS.map((item) => {
					const selected = accent === item.option;
					return (
						<button
							key={item.option}
							type="button"
							aria-pressed={selected}
							onClick={() => setAppearance("accent", item.option)}
							className="flex w-12 flex-col items-center gap-1.5"
						>
							<span
								className={`h-7 w-7 rounded-full border border-line transition ${
									selected ? "outline outline-2 outline-offset-2 outline-accent" : ""
								}`}
								style={{ background: item[theme] || item.dark }}
							/>
							<span className={`text-xs ${selected ? "font-medium text-fg" : "font-normal text-muted"}`}>{item.label}</span>
						</button>
					);
				})}
			</span>
		</div>
	);
}
