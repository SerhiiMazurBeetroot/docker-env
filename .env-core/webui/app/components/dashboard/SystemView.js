"use client";

import { useCallback, useEffect, useState } from "react";
import { useSiteActions } from "../actions/SiteActionsProvider";
import { useSnapshot } from "../snapshot/SnapshotProvider";
import { useConfirm } from "../ui/Dialog";
import Skeleton from "../ui/Skeleton";
import HealthPanel from "../system/HealthPanel";
import ServicesTable from "../system/ServicesTable";
import DockerCard from "../system/DockerCard";
import StorageCard from "../system/StorageCard";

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

/* System page: health checks, docker-env's services, Docker, and docker-env's storage. */
export default function SystemView({ services = [], loading, setup }) {
	const { busy, pending, run, followLogs, logContainer, dozzleBase } = useSiteActions();
	const { systemResources } = useSnapshot();
	const [info, reloadInfo] = useSystemInfo();
	const [confirm, confirmDialog] = useConfirm();
	const clearing = !!busy["system:nginx-logs"];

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
		<div className="grid gap-5">
			<HealthPanel setup={setup} loading={loading} />

			{loading ? (
				<Skeleton className="h-60" />
			) : (
				<ServicesTable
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
				/>
			</div>
			{confirmDialog}
		</div>
	);
}
