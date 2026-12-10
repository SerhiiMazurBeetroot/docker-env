"use client";



export function ActionCard({ icon, title, text, primary = false, disabled, onClick }) {
	return (
		<button
			type="button"
			disabled={disabled}
			onClick={onClick}
			className={`flex items-start gap-3 rounded-xl border p-3 text-left transition disabled:pointer-events-none disabled:opacity-40 ${
				primary ? "border-accent/50 bg-accent/10 hover:bg-accent/15" : "border-line bg-raised hover:border-fg/30"
			}`}
		>
			<span
				className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
					primary ? "bg-accent/90 text-[#04222a]" : "bg-fg/10 text-fg"
				}`}
			>
				{icon}
			</span>
			<span className="min-w-0">
				<span className="block text-[13px] font-bold">{title}</span>
				<span className="block text-[12px] text-muted">{text}</span>
			</span>
		</button>
	);
}

export function TabButton({ active, onClick, children }) {
	return (
		<button
			type="button"
			onClick={onClick}
			aria-pressed={active}
			className={`-mb-px inline-flex items-center border-b-2 px-3 py-2 text-[13px] font-semibold transition ${
				active ? "border-accent text-fg" : "border-transparent text-muted hover:text-fg"
			}`}
		>
			{children}
		</button>
	);
}

export function StatusPill({ running }) {
	return (
		<span
			className={`mt-1 inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
				running ? "bg-ok/15 text-ok" : "bg-warn/15 text-warn"
			}`}
		>
			<span className={`h-1.5 w-1.5 rounded-full ${running ? "bg-ok" : "bg-warn"}`} />
			{running ? "Running" : "Stopped"}
		</span>
	);
}
