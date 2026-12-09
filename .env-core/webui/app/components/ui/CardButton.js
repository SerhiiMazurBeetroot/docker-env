"use client";

import { Spinner } from "./Icons";

// The small bordered button of cards and site pages: Start, Stop, Restore … tone "start"
// or "stop" colors it; iconOnly keeps the label as its tooltip and accessible name.
export default function CardButton({ label, icon, tone = "", iconOnly = false, disabled, loading, onClick }) {
	const tones = {
		start: "border-ok/50 text-ok hover:bg-ok/10 hover:shadow-[0_0_14px_-4px_rgb(var(--ok)/0.8)]",
		stop: "border-danger/50 text-danger hover:bg-danger/10 hover:shadow-[0_0_14px_-4px_rgb(var(--danger)/0.8)]",
	};
	return (
		<button
			type="button"
			disabled={disabled}
			onClick={onClick}
			title={iconOnly ? label : undefined}
			aria-label={iconOnly ? label : undefined}
			className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border text-[12px] ${iconOnly ? "w-8" : "px-2.5"} font-semibold transition disabled:pointer-events-none disabled:opacity-40 ${
				tones[tone] || "border-line text-fg hover:border-accent/50 hover:text-accent"
			}`}
		>
			{loading ? <Spinner className="h-3.5 w-3.5" /> : icon}
			{iconOnly ? null : label}
		</button>
	);
}
