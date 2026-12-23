"use client";

import { useCallback, useEffect, useState } from "react";
import { cpusLabel, limitChoices, memoryLabel } from "../../lib/limits";
import { formatBytes } from "../../lib/format";
import { useSiteActions } from "../actions/SiteActionsProvider";
import { Spinner } from "../ui/Icons";
import { Panel, Row } from "./pageParts";

const SELECT =
	"h-8 w-44 max-w-full rounded-lg border border-line bg-raised pl-2.5 pr-8 font-mono text-[13px] outline-none focus:border-accent/50 disabled:opacity-50";

/*
 * Settings → CPU and memory limits: the most each container of the site may use, so one that
 * runs away can not take the whole computer. Apply makes the containers again: seconds.
 */
export default function SiteLimits({ project }) {
	const { busy, run } = useSiteActions();
	const domain = project.domain;
	const [info, setInfo] = useState(null);
	const [error, setError] = useState("");
	const [picked, setPicked] = useState({});
	const siteBusy = !!busy[domain];
	const applying = busy[domain] === "limits";

	const load = useCallback(() => {
		fetch(`/api/projects/${encodeURIComponent(domain)}/limits`, { cache: "no-store" })
			.then((response) => response.json())
			.then((body) => {
				if (!body?.ok) throw new Error(body?.error || "Could not read the limits");
				setInfo(body);
				setPicked({});
				setError("");
			})
			.catch((err) => setError(err.message || "Could not read the limits"));
	}, [domain]);

	useEffect(() => {
		load();
	}, [load]);

	const cpus = picked.cpus ?? info?.cpus ?? "";
	const memory = picked.memory ?? info?.memory ?? "";
	const changes = {};
	if (info && cpus !== info.cpus) changes.cpus = cpus || "none";
	if (info && memory !== info.memory) changes.memory = memory || "none";
	const changed = Object.keys(changes).length > 0;
	const docker = info?.docker || {};

	function pick(key, value) {
		setPicked((current) => ({ ...current, [key]: value }));
	}

	return (
		<Panel title="CPU and memory limits" hint="The most each container of this site may use, so one that runs away can't slow down the whole computer.">
			{error ? <p className="m-0 border-b border-line px-4 py-3 text-sm text-danger">{error}</p> : null}
			{!info && !error ? (
				<p className="m-0 flex items-center gap-2 px-4 py-3 text-sm text-muted">
					<Spinner className="h-3.5 w-3.5" /> Reading limits…
				</p>
			) : null}
			{info ? (
				<dl className="m-0">
					<Row label="CPU" note={docker.cpus ? `Docker has ${cpusLabel(String(docker.cpus))} here` : ""}>
						<select
							value={cpus}
							disabled={siteBusy}
							onChange={(event) => pick("cpus", event.target.value)}
							aria-label="CPU limit"
							className={SELECT}
						>
							{limitChoices(info.cpuChoices, info.cpus).map((item) => (
								<option key={item} value={item}>
									{cpusLabel(item)}
									{item === info.cpus ? " (current)" : ""}
								</option>
							))}
						</select>
					</Row>
					<Row
						label="Memory"
						note={`${docker.memory ? `Docker has ${formatBytes(docker.memory)} here. ` : ""}A container that needs more than its limit is stopped.`}
						last={!changed}
					>
						<select
							value={memory}
							disabled={siteBusy}
							onChange={(event) => pick("memory", event.target.value)}
							aria-label="Memory limit"
							className={SELECT}
						>
							{limitChoices(info.memoryChoices, info.memory).map((item) => (
								<option key={item} value={item}>
									{memoryLabel(item)}
									{item === info.memory ? " (current)" : ""}
								</option>
							))}
						</select>
					</Row>
				</dl>
			) : null}
			{changed ? (
				<div className="flex flex-wrap items-center gap-2 bg-accent/[0.07] px-4 py-2.5 text-sm">
					<span className="min-w-0 flex-1 basis-48 text-muted">
						{project.running ? "Restarts the site with the new limits: it is down for a few seconds." : "Used from the next start."}
					</span>
					<div className="ml-auto flex items-center gap-2">
						<button
							type="button"
							onClick={() => run.limits(domain, changes, load)}
							disabled={siteBusy}
							className="h-8 rounded-lg bg-accent px-3 text-[13px] font-semibold text-ink hover:brightness-110 disabled:opacity-50"
						>
							{applying ? "Applying…" : "Apply"}
						</button>
						<button
							type="button"
							onClick={() => setPicked({})}
							disabled={siteBusy}
							className="h-8 rounded-lg px-2.5 text-[13px] text-muted hover:text-fg disabled:opacity-50"
						>
							Cancel
						</button>
					</div>
				</div>
			) : null}
		</Panel>
	);
}
