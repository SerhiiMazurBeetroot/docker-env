"use client";

import Link from "next/link";
import { formatBytes } from "../../lib/format";
import { sitePath } from "../../lib/commands";
import Skeleton from "../ui/Skeleton";
import { Spinner } from "../ui/Icons";

function detail(item) {
	const files = `${item.files} file${item.files === 1 ? "" : "s"}`;
	if (item.sites) return `${files} · ${item.sites} site${item.sites === 1 ? "" : "s"}`;
	return files;
}

/* System page: what docker-env keeps on disk (backups, snapshots, exports, Nginx logs). */
export default function StorageCard({ storage, loading, error, onClearLogs, clearing }) {
	return (
		<section className="flex flex-col rounded-2xl border border-line bg-panel/90 px-4 py-3.5" aria-label="docker-env storage">
			<div className="mb-1.5 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
				<h3 className="m-0 text-[15px] font-semibold">docker-env storage</h3>
				{storage?.ok ? <span className="font-mono text-[12px] text-muted">.env-core/data · {formatBytes(storage.data) || "0 B"}</span> : null}
			</div>
			{loading ? (
				<div className="grid gap-2 pt-1">
					{[0, 1, 2, 3].map((index) => (
						<Skeleton key={index} className="h-7 rounded-lg" />
					))}
				</div>
			) : error || !storage?.ok ? (
				<p className="m-0 text-[13px] text-danger">{error || "Could not read the storage folders."}</p>
			) : (
				<ul className="m-0 list-none p-0">
					{storage.items.map((item) => (
						<li
							key={item.id}
							className="flex min-h-[44px] flex-wrap items-center gap-x-3 gap-y-0.5 border-b border-line py-1.5 text-[13px] last:border-b-0"
						>
							<span className="w-24 shrink-0">{item.label}</span>
							<span className="min-w-0 font-mono text-[12px] text-muted">
								{item.files ? detail(item) : "empty"}
								{item.largest ? (
									<>
										{" · largest "}
										<Link href={sitePath(item.largest.domain, item.tab)} className="text-accent hover:underline">
											{item.largest.domain}
										</Link>
									</>
								) : null}
							</span>
							<span className="ml-auto font-mono text-[12px]">{formatBytes(item.bytes) || "0 B"}</span>
							{item.id === "logs" ? (
								<button
									type="button"
									onClick={onClearLogs}
									disabled={clearing || !item.bytes}
									title={item.bytes ? "" : "The logs are empty"}
									className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-line bg-raised px-2.5 py-1 text-[12px] font-semibold hover:border-accent/40 hover:text-accent disabled:opacity-50"
								>
									{clearing ? <Spinner className="h-3 w-3" /> : null}
									Clear…
								</button>
							) : null}
						</li>
					))}
				</ul>
			)}
		</section>
	);
}
