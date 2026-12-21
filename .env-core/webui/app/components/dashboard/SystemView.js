"use client";

import { useCallback, useEffect, useState } from "react";
import { useSiteActions } from "../actions/SiteActionsProvider";
import { useSnapshot } from "../snapshot/SnapshotProvider";
import { useConfirm } from "../ui/Dialog";
import Skeleton from "../ui/Skeleton";
import HealthPanel from "../system/HealthPanel";
import ServicesPanel from "../system/ServicesPanel";
import DockerCard from "../system/DockerCard";
import StorageCard from "../system/StorageCard";
import PageHeader from "../ui/PageHeader";
import { Chip } from "./SummaryStats";
import { formatBytes } from "../../lib/format";

const INFO_REFRESH_MS = 60 * 1000;

// Docker and storage numbers change slowly: read them on open and once a minute.
function useSystemInfo() {
	const [info, setInfo] = useState({ loading: true, error: "", docker: null, storage: null });
	const load = useCallback(async () => {
		try {
			const response = await fetch("/api/system/info", { cache: "no-store" });
			const data = await response.json();
			if (!response.ok || !data.ok) throw new Error(data.error || `The Web UI answered ${response.status}`);
			setInfo({ loading: false, error: "", docker: data.docker, storage: data.storage });
		} catch (err) {
			setInfo((current) => ({ ...current, loading: false, error: err.message || "Could not read the system info" }));
		}
	}, []);
	useEffect(() => {
		const first = setTimeout(load, 0);
		const timer = setInterval(load, INFO_REFRESH_MS);
		return () => {
			clearTimeout(first);
			clearInterval(timer);
		};
	}, [load]);
	return [info, load];
}

// The line of facts beside the title: health first, so a problem is the first thing read.
function SystemSummary({ setup, services, docker, storage }) {
	const items = setup?.items || [];
	const failing = items.filter((item) => !item.ok);
	const tone = failing.length ? (failing.every((item) => item.tone === "warn") ? "warn" : "danger") : "ok";
	const running = services.filter((item) => item.running).length;
	return (
		<ul className="m-0 flex list-none flex-wrap items-center gap-1.5 p-0" aria-label="Summary">
			{items.length ? (
				<Chip>
					<span className={`h-2 w-2 rounded-full ${tone === "ok" ? "bg-ok" : tone === "warn" ? "bg-warn" : "bg-danger"}`} aria-hidden />
					{failing.length ? (
						<span className={tone === "warn" ? "text-warn" : "text-danger"}>
							{failing.length} {failing.length === 1 ? "needs" : "need"} attention
						</span>
					) : (
						"All checks pass"
					)}
				</Chip>
			) : null}
			{services.length ? (
				<Chip>
					<span className="tabular-nums text-fg">{running}</span> of {services.length} services up
				</Chip>
			) : null}
			{docker?.ok && docker.disk?.total ? (
				<Chip>
					Docker <span className="font-mono tabular-nums text-fg">{formatBytes(docker.disk.total)}</span>
				</Chip>
			) : null}
			{storage?.ok ? (
				<Chip>
					docker-env <span className="font-mono tabular-nums text-fg">{formatBytes(storage.data) || "0 B"}</span>
				</Chip>
			) : null}
		</ul>
	);
}

/*
 * System page, on one screen: problems first (Health), then docker-env's services, then
 * Docker and docker-env's storage side by side. Its width comes from PageMain.
 */
export default function SystemView({ services = [], loading, setup, header }) {
	const { busy, pending, run, followLogs, logContainer, dozzleBase } = useSiteActions();
	const { systemResources } = useSnapshot();
	const [info, reloadInfo] = useSystemInfo();
	const [confirm, confirmDialog] = useConfirm();
	const clearing = !!busy["system:nginx-logs"];
	const clearingBackups = !!busy["system:backups"];

	async function clearBackups(scope) {
		await run.clearBackups(scope);
		reloadInfo();
	}

	async function clearLogs() {
		const ok = await confirm({
			title: "Clear the Nginx logs?",
			message: "Empties access.log and error.log. Nginx keeps writing to them.",
			confirmLabel: "Clear logs",
			danger: true,
		});
		if (!ok) return;
		await run.clearNginxLogs();
		reloadInfo();
	}

	return (
		<>
			<PageHeader eyebrow={header?.eyebrow} title={header?.title}>
				<div className="pb-1">
					<SystemSummary setup={setup} services={services} docker={info.docker} storage={info.storage} />
				</div>
			</PageHeader>

			<div className="grid gap-5">
				<HealthPanel setup={setup} loading={loading} />

				{loading ? (
					<Skeleton className="h-60 rounded-2xl" />
				) : (
					<ServicesPanel
						services={services}
						resources={systemResources || {}}
						busy={busy}
						pending={pending}
						onAction={run.system}
						onLogs={followLogs}
						onClearLogs={clearLogs}
						clearing={clearing}
						logContainer={logContainer}
						dozzleBase={dozzleBase}
					/>
				)}

				<div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,22rem),1fr))] gap-5">
					<DockerCard docker={info.docker} loading={info.loading} error={info.error} />
					<StorageCard
						storage={info.storage}
						loading={info.loading}
						error={info.error}
						onClearLogs={clearLogs}
						clearing={clearing}
						onClearBackups={clearBackups}
						clearingBackups={clearingBackups}
					/>
				</div>
			</div>
			{confirmDialog}
		</>
	);
}
