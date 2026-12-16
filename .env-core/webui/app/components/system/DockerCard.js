"use client";

import { formatBytes } from "../../lib/format";
import Skeleton from "../ui/Skeleton";

const PARTS = [
	{ key: "images", label: "images", tone: "bg-c1", text: "text-c1" },
	{ key: "volumes", label: "volumes", tone: "bg-c2", text: "text-c2" },
	{ key: "cache", label: "build cache", tone: "bg-c3", text: "text-c3" },
	{ key: "containers", label: "containers", tone: "bg-c4", text: "text-c4" },
];

function Figure({ label, value }) {
	return (
		<div className="rounded-xl bg-raised px-3 py-2.5">
			<p className="m-0 font-mono text-[10px] uppercase tracking-[0.12em] text-muted">{label}</p>
			<p className="m-0 mt-1 font-mono text-base">{value}</p>
		</div>
	);
}

/* System page: Docker's version, the resources it has, and its disk use. Read only. */
export default function DockerCard({ docker, loading, error }) {
	const disk = docker?.disk;
	const total = disk?.total || 0;

	return (
		<section className="flex flex-col gap-3 rounded-2xl border border-line bg-panel/90 px-4 py-3.5" aria-label="Docker">
			<div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
				<h3 className="m-0 text-[15px] font-semibold">Docker</h3>
				{docker?.ok ? (
					<span className="font-mono text-[12px] text-muted">
						{[docker.platform, docker.engine ? `Engine ${docker.engine}` : ""].filter(Boolean).join(" · ")}
					</span>
				) : null}
			</div>

			{loading ? (
				<>
					<div className="grid grid-cols-3 gap-2.5">
						<Skeleton className="h-[58px] rounded-xl" />
						<Skeleton className="h-[58px] rounded-xl" />
						<Skeleton className="h-[58px] rounded-xl" />
					</div>
					<Skeleton className="h-12 rounded-xl" />
				</>
			) : error || !docker?.ok ? (
				<p className="m-0 text-[13px] text-danger">{error || docker?.error || "Could not read Docker."}</p>
			) : (
				<>
					<div className="grid grid-cols-3 gap-2.5">
						<Figure label="CPUs" value={docker.cpus || "—"} />
						<Figure label="Memory" value={formatBytes(docker.memory) || "—"} />
						<Figure label="Containers" value={`${docker.containers} · ${docker.running} up`} />
					</div>
					{disk ? (
						<div>
							<div className="mb-1.5 flex flex-wrap justify-between gap-x-3 text-[12px]">
								<span>Disk used by Docker</span>
								<span className="font-mono">
									{formatBytes(total) || "0 B"}
									{disk.reclaimable ? ` · ${formatBytes(disk.reclaimable)} reclaimable` : ""}
								</span>
							</div>
							<div className="flex h-1.5 overflow-hidden rounded-full bg-raised" aria-hidden="true">
								{total
									? PARTS.map((part) =>
											disk[part.key] ? (
												<span key={part.key} className={part.tone} style={{ width: `${(disk[part.key] / total) * 100}%` }} />
											) : null,
										)
									: null}
							</div>
							<ul className="m-0 mt-2 flex list-none flex-wrap gap-x-3.5 gap-y-1 p-0 font-mono text-[12px] text-muted">
								{PARTS.map((part) => (
									<li key={part.key} className="inline-flex items-center gap-1.5">
										<span className={`h-2 w-2 rounded-sm ${part.tone}`} aria-hidden="true" />
										{part.label} {formatBytes(disk[part.key]) || "0 B"}
									</li>
								))}
							</ul>
						</div>
					) : (
						<p className="m-0 text-[12px] text-muted">Docker did not say how much disk it uses.</p>
					)}
					<p className="m-0 text-[12px] text-muted">
						Cleaning up affects all of Docker, not only docker-env, so it is left to you:{" "}
						<code className="font-mono text-chip">docker system prune</code>
					</p>
				</>
			)}
		</section>
	);
}
