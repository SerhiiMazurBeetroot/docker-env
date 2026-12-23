"use client";

import { formatBytes } from "../../lib/format";
import Skeleton from "../ui/Skeleton";
import { Panel } from "../site/pageParts";

// The kinds of disk use `docker system df` reports, in the bar's order, each with what it
// is in plain words and the noun for its count.
const PARTS = [
	{ key: "images", label: "Images", tone: "bg-c1", about: "What containers are made from", noun: ["image", "images"] },
	{ key: "volumes", label: "Volumes", tone: "bg-c2", about: "Data kept between restarts, such as site databases", noun: ["volume", "volumes"] },
	{ key: "cache", label: "Build cache", tone: "bg-c3", about: "Leftovers from building images", noun: ["entry", "entries"] },
	{ key: "containers", label: "Containers", tone: "bg-c4", about: "Files containers wrote outside their volumes", noun: ["container", "containers"] },
];

// A boxed figure with a short line under it that says what the number is.
function Figure({ label, value, note }) {
	return (
		<div className="min-w-0 rounded-xl border border-line bg-raised/40 px-2 py-2.5 sm:px-3">
			<p className="m-0 font-mono text-[10px] uppercase tracking-[0.06em] text-muted sm:tracking-[0.12em]">{label}</p>
			<p className="m-0 mt-0.5 truncate font-mono text-[15px] tabular-nums sm:text-[17px]">{value}</p>
			<p className="m-0 truncate text-[11px] text-muted">{note}</p>
		</div>
	);
}

function countLine(part, kind) {
	if (!kind?.count) return "";
	const noun = part.noun[kind.count === 1 ? 0 : 1];
	if (part.key === "cache") return `${kind.count} ${noun}`;
	return `${kind.count} ${noun} · ${kind.active} in use`;
}

// One kind of disk use: its colour, name, what it is and how many; its size and the
// part Docker counts as unused.
function DiskRow({ part, size, kind }) {
	const count = countLine(part, kind);
	return (
		<li className="flex items-start gap-3 border-t border-line py-2.5 first:border-t-0">
			<span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-sm ${part.tone}`} aria-hidden="true" />
			<div className="min-w-0 flex-1">
				<p className="m-0 text-[13px] font-semibold">{part.label}</p>
				<p className="m-0 text-[12px] text-muted">
					{part.about}
					{count ? <span className="whitespace-nowrap"> · {count}</span> : null}
				</p>
			</div>
			<div className="shrink-0 text-right">
				<p className="m-0 font-mono text-[13px] tabular-nums">{formatBytes(size) || "0 B"}</p>
				{kind?.unused ? <p className="m-0 font-mono text-[11px] text-muted">{formatBytes(kind.unused)} unused</p> : null}
			</div>
		</li>
	);
}

/*
 * System page: Docker on this computer (all of it, not only docker-env): what it can use,
 * its containers, and the disk it takes, by kind, with what each kind is. Read only:
 * cleaning up is left to the user.
 */
export default function DockerCard({ docker, loading, error }) {
	const disk = docker?.disk;
	const total = disk?.total || 0;
	const version = docker?.ok ? [docker.platform, docker.engine ? `Engine ${docker.engine}` : ""].filter(Boolean).join(" · ") : "";

	return (
		<Panel title="Docker" action={version ? <span className="truncate font-mono text-[11px] text-muted">{version}</span> : null}>
			<div className="flex flex-col gap-4 p-4">
				{loading ? (
					<>
						<div className="grid grid-cols-3 gap-2.5">
							{[0, 1, 2].map((index) => (
								<Skeleton key={index} className="h-[70px] rounded-xl" />
							))}
						</div>
						<Skeleton className="h-40 rounded-xl" />
					</>
				) : error || !docker?.ok ? (
					<p className="m-0 text-[13px] text-danger">{error || docker?.error || "Could not read Docker."}</p>
				) : (
					<>
						<p className="m-0 text-[12px] text-muted">All of Docker on this computer, not only docker-env.</p>
						<div className="grid grid-cols-3 gap-2.5">
							<Figure label="CPUs" value={docker.cpus || "—"} note="for Docker" />
							<Figure label="Memory" value={formatBytes(docker.memory) || "—"} note="for Docker" />
							<Figure label="Containers" value={docker.running} note={`of ${docker.containers} running`} />
						</div>
						{disk ? (
							<div>
								<div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
									<p className="m-0 font-mono text-[10px] uppercase tracking-[0.12em] text-muted">Disk used by Docker</p>
									<p className="m-0 font-mono text-[15px] tabular-nums">{formatBytes(total) || "0 B"}</p>
								</div>
								<div className="flex h-2 gap-px overflow-hidden rounded-full bg-raised" aria-hidden="true">
									{total
										? PARTS.map((part) =>
												disk[part.key] ? (
													<span key={part.key} className={part.tone} style={{ width: `${(disk[part.key] / total) * 100}%` }} />
												) : null,
											)
										: null}
								</div>
								<ul className="m-0 mt-2 list-none p-0">
									{PARTS.map((part) => (
										<DiskRow key={part.key} part={part} size={disk[part.key]} kind={disk.kinds?.[part.key]} />
									))}
								</ul>
								{disk.reclaimable ? (
									<div className="mt-2 rounded-xl border border-line bg-raised/40 px-3 py-2.5 text-[12px] text-muted">
										<p className="m-0">
											Docker counts <span className="font-mono text-fg">{formatBytes(disk.reclaimable)}</span> as unused. Freeing it
											affects all of Docker, not only docker-env, so it is left to you:
										</p>
										<code className="mt-1.5 block w-fit rounded-md bg-ink/60 px-2 py-1 font-mono text-[12px] text-chip">docker system prune</code>
										<p className="m-0 mt-1.5">
											It keeps volumes unless you add <code className="font-mono text-chip">--volumes</code>: a volume no container
											uses can still hold a site&apos;s database.
										</p>
									</div>
								) : null}
							</div>
						) : (
							<p className="m-0 text-[12px] text-muted">Docker did not say how much disk it uses.</p>
						)}
					</>
				)}
			</div>
		</Panel>
	);
}
