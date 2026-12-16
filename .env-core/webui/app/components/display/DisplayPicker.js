"use client";

import { useAppearance } from "../theme/AppearanceProvider";
import { useDisplay } from "./DisplayProvider";

function LayoutCard({ option, label, selected, onSelect, children }) {
	return (
		<button type="button" aria-pressed={selected} onClick={() => onSelect(option)} className="flex flex-col items-center gap-1.5">
			<span
				className={`flex h-12 w-20 flex-col justify-center gap-1 overflow-hidden rounded-md border border-line p-1.5 transition ${
					selected ? "outline outline-2 outline-offset-2 outline-accent" : ""
				}`}
			>
				{children}
			</span>
			<span className={`text-xs ${selected ? "font-medium text-fg" : "font-normal text-muted"}`}>{label}</span>
		</button>
	);
}

export default function DisplayPicker() {
	const { density, setDensity } = useDisplay();

	return (
		<div className="flex min-h-[3.25rem] flex-col gap-3 py-3.5 text-sm font-medium sm:flex-row sm:items-start sm:justify-between">
			<span className="min-w-0 flex-1">
				<span className="inline-flex items-center gap-2">Project cards</span>
				<span className="mt-0.5 block text-xs font-normal text-muted">
					Layout of the Sites page. Comfortable shows one wide card per row with a large CPU chart, Compact shows one line per site, and Grid fits small tiles side by side.
				</span>
			</span>
			<span className="flex shrink-0 items-center gap-2">
				<div className="flex gap-3">
					<LayoutCard
						option="comfortable"
						label="Comfortable"
						selected={density === "comfortable"}
						onSelect={setDensity}
					>
						{["bg-fg/15", "bg-fg/10"].map((shade) => (
							<span key={shade} className={`flex h-5 w-full gap-1 rounded-sm p-0.5 ${shade}`}>
								<span className="w-2/5 rounded-[2px] bg-fg/25" />
								<span className="flex-1 rounded-[2px] bg-accent/40" />
							</span>
						))}
					</LayoutCard>
					<LayoutCard option="compact" label="Compact" selected={density === "compact"} onSelect={setDensity}>
						<span className="h-2 w-full rounded-sm bg-fg/20" />
						<span className="h-2 w-full rounded-sm bg-fg/15" />
						<span className="h-2 w-full rounded-sm bg-fg/10" />
					</LayoutCard>
					<LayoutCard option="grid" label="Grid" selected={density === "grid"} onSelect={setDensity}>
						<span className="grid grid-cols-2 gap-1">
							<span className="h-4 rounded-sm bg-fg/20" />
							<span className="h-4 rounded-sm bg-fg/14" />
							<span className="h-4 rounded-sm bg-fg/10" />
							<span className="h-4 rounded-sm bg-fg/16" />
						</span>
					</LayoutCard>
				</div>
			</span>
		</div>
	);
}

export function SidebarPicker() {
	const { sidebar, setAppearance } = useAppearance();
	const select = (next) => setAppearance("sidebar", next);

	return (
		<div className="flex min-h-[3.25rem] flex-col gap-3 py-3.5 text-sm font-medium sm:flex-row sm:items-start sm:justify-between">
			<span className="min-w-0 flex-1">
				<span className="inline-flex items-center gap-2">Sidebar</span>
				<span className="mt-0.5 block text-xs font-normal text-muted">
					Full shows the menu with its names; Narrow keeps only the icons and leaves more room for the page. On phones the menu is always the top bar.
				</span>
			</span>
			<span className="flex shrink-0 items-center gap-2">
				<div className="flex gap-3">
					<LayoutCard option="full" label="Full" selected={sidebar === "full"} onSelect={select}>
						<SidebarPreview labels />
					</LayoutCard>
					<LayoutCard option="narrow" label="Narrow" selected={sidebar === "narrow"} onSelect={select}>
						<SidebarPreview />
					</LayoutCard>
				</div>
			</span>
		</div>
	);
}

function SidebarPreview({ labels = false }) {
	return (
		<span className="flex h-full w-full gap-1">
			<span className={`flex flex-col gap-1 rounded-sm bg-fg/15 p-0.5 ${labels ? "w-2/5" : "w-2"}`}>
				{["bg-accent/50", "bg-fg/25", "bg-fg/25"].map((shade, index) => (
					<span key={index} className={`h-1 rounded-[2px] ${shade}`} />
				))}
			</span>
			<span className="flex-1 rounded-sm bg-fg/10" />
		</span>
	);
}
