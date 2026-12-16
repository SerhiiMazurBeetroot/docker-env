"use client";

import { useAppearance } from "./AppearanceProvider";

function Toggle({ checked, onChange, label }) {
	return (
		<button
			type="button"
			role="switch"
			aria-checked={checked}
			aria-label={label}
			onClick={() => onChange(!checked)}
			className={`relative h-5 w-9 rounded-full transition ${checked ? "bg-accent" : "bg-fg/15"}`}
		>
			<span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-[left] ${checked ? "left-4" : "left-0.5"}`} />
		</button>
	);
}

function Row({ title, hint, children }) {
	return (
		<div className="flex min-h-[3.25rem] items-start justify-between gap-3 py-3.5 text-sm font-medium">
			<span className="min-w-0 flex-1">
				<span className="inline-flex items-center gap-2">{title}</span>
				<span className="mt-0.5 block text-xs font-normal text-muted">{hint}</span>
			</span>
			<span className="flex shrink-0 items-center gap-2">{children}</span>
		</div>
	);
}

// Settings → Appearance: less motion, and the neon glows.
export function MotionToggle() {
	const { motion, setAppearance } = useAppearance();
	return (
		<Row
			title="Reduce motion"
			hint="Stops the pulsing status dots, progress bars, spinners and the logo animation. Off follows your system's setting."
		>
			<Toggle label="Reduce motion" checked={motion === "reduce"} onChange={(on) => setAppearance("motion", on ? "reduce" : "system")} />
		</Row>
	);
}

export function GlowToggle() {
	const { glow, setAppearance } = useAppearance();
	return (
		<Row
			title="Glow effects"
			hint="The light around status dots, running cards, the logo and the current menu item. Strongest in the Neon theme."
		>
			<Toggle label="Glow effects" checked={glow === "on"} onChange={(on) => setAppearance("glow", on ? "on" : "off")} />
		</Row>
	);
}
