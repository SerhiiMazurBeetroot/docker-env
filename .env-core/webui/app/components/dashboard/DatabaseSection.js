"use client";

import { IconDatabase, Spinner } from "../ui/Icons";
import { databaseLabel, useDatabaseInfo } from "./DatabaseModal";

// Short database line in the project drawer. The tools themselves live in DatabaseModal.
export default function DatabaseSection({ domain, onOpen }) {
	const { info, error } = useDatabaseInfo(domain);

	if (error) {
		return (
			<section>
				<SectionTitle>Database</SectionTitle>
				<p className="m-0 text-sm text-danger">{error}</p>
			</section>
		);
	}

	if (!info) {
		return (
			<section>
				<SectionTitle>Database</SectionTitle>
				<p className="m-0 flex items-center gap-2 text-sm text-muted">
					<Spinner className="h-3.5 w-3.5" /> Reading database…
				</p>
			</section>
		);
	}

	if (!info.dbType) return null;

	const count = info.files.length;
	return (
		<section>
			<SectionTitle>Database</SectionTitle>
			<div className="flex items-center gap-3 rounded-lg border border-line bg-raised px-3 py-2">
				<div className="min-w-0 flex-1 text-sm">
					<span className="font-semibold">{databaseLabel(info.dbType)}</span>
					{info.dbName ? <span className="font-mono text-xs text-muted"> · {info.dbName}</span> : null}
					<span className={info.running ? "text-ok" : "text-warn"}> · {info.running ? "running" : "stopped"}</span>
					<div className="text-[11px] text-muted">
						{count ? `${count} dump${count === 1 ? "" : "s"}` : "No dumps yet"}
					</div>
				</div>
				<button
					type="button"
					onClick={onOpen}
					className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-accent/90 px-3 text-[12px] font-semibold text-[#04222a] hover:brightness-110"
				>
					<IconDatabase className="h-3.5 w-3.5" />
					Database tools
				</button>
			</div>
		</section>
	);
}

function SectionTitle({ children }) {
	return <h3 className="mb-2 mt-0 text-[10px] font-bold uppercase tracking-wider text-muted">{children}</h3>;
}
