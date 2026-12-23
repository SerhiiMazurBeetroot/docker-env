// The System page's numbers: uptime, published ports, Docker disk use. Pure, unit tested,
// used by the browser and the server.

// "512 B", "16.4GB", "1.2 GiB", "980kB" → bytes; 0 for anything else.
export function parseSize(text) {
	const match = String(text || "")
		.trim()
		.match(/^([\d.]+)\s*([KMGT]?i?B)/i);
	if (!match) return 0;
	const amount = Number(match[1]);
	if (!Number.isFinite(amount)) return 0;
	const unit = match[2].toUpperCase();
	const factor = unit.startsWith("K")
		? 1024
		: unit.startsWith("M")
			? 1024 ** 2
			: unit.startsWith("G")
				? 1024 ** 3
				: unit.startsWith("T")
					? 1024 ** 4
					: 1;
	return amount * factor;
}

// `docker ps` Status → how long it has been up: "Up 3 days (healthy)" → "3 days",
// "Up 16 minutes" → "16 min", "Up About an hour" → "1 hour", "Up Less than a second" →
// "under 1 s". Short, so it fits a phone's column; "" when it is not up.
export function uptimeFromStatus(status) {
	const match = String(status || "").match(/^Up\s+(.+?)(\s+\((?:healthy|unhealthy|health: starting|starting|Paused)\))?$/i);
	if (!match) return "";
	const text = match[1].trim();
	if (/^less than a second$/i.test(text)) return "under 1 s";
	return text
		.replace(/^about an? /i, "1 ")
		.replace(/ minutes?$/, " min")
		.replace(/ seconds?$/, " s");
}

// `docker ps` Ports → the host ports it publishes, each once, in order:
// "0.0.0.0:8080->80/tcp, [::]:8080->80/tcp, 127.0.0.1:7007->8080/tcp" → [8080, 7007].
export function publishedHostPorts(portsText) {
	const ports = [];
	for (const match of String(portsText || "").matchAll(/:(\d+)->\d+\/(?:tcp|udp)/g)) {
		const port = Number(match[1]);
		if (!ports.includes(port)) ports.push(port);
	}
	return ports;
}

// The ports docker-env needs on this computer and the container meant to hold each.
export function expectedPorts({ webuiContainer = "nginx-webui", webuiPort = 7777 } = {}) {
	return [
		{ port: 8080, container: "nginx-proxy" },
		{ port: 443, container: "nginx-proxy" },
		{ port: 7007, container: "nginx-dozzle" },
		{ port: Number(webuiPort) || 7777, container: webuiContainer },
	];
}

// Who holds each port docker-env needs, from running containers ({ name, ports }).
// A port held by another container is a conflict: the service meant for it can not
// start. Ports nobody holds are free as far as Docker knows (a program outside Docker
// can still hold one; the service then fails to start with "port is already allocated").
export function portCheck(containers, expected) {
	const held = expected.map((item) => {
		const holder = (containers || []).find((row) => publishedHostPorts(row.ports).includes(item.port));
		return { port: item.port, expected: item.container, by: holder ? holder.name : "" };
	});
	const conflicts = held.filter((item) => item.by && item.by !== item.expected);
	const free = held.filter((item) => !item.by).map((item) => item.port);
	const ports = held.map((item) => item.port).join(" · ");
	let hint = `${ports} held by docker-env`;
	if (conflicts.length) {
		hint = conflicts.map((item) => `${item.port} is held by ${item.by}`).join(", ");
	} else if (free.length) {
		hint = `${ports} · ${free.join(", ")} not in use (its service is stopped)`;
	}
	return { ok: conflicts.length === 0, hint, held, conflicts };
}

// `docker system df --format '{{json .}}'` rows → sizes in bytes for the disk bar, and per
// kind (`kinds`) how many there are, how many are in use, and how much is unused.
export function dockerDiskUse(rows) {
	const byType = { images: 0, containers: 0, volumes: 0, cache: 0 };
	const kinds = {};
	let reclaimable = 0;
	for (const row of rows || []) {
		const type = String(row.Type || "").toLowerCase();
		const size = parseSize(row.Size);
		let key = "";
		if (type.startsWith("image")) key = "images";
		else if (type.startsWith("container")) key = "containers";
		else if (type.startsWith("local volume") || type.startsWith("volume")) key = "volumes";
		else if (type.startsWith("build cache")) key = "cache";
		else continue;
		const unused = parseSize(row.Reclaimable);
		byType[key] += size;
		reclaimable += unused;
		kinds[key] = { count: Number(row.TotalCount) || 0, active: Number(row.Active) || 0, unused };
	}
	const total = byType.images + byType.containers + byType.volumes + byType.cache;
	return { ...byType, total, reclaimable, kinds };
}
