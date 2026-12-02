// Container helpers safe to use in the browser.

// "0.0.0.0:3313->3000/tcp, [::]:3313->3000/tcp" -> "port 3313"
export function publishedPorts(text) {
	const ports = new Set();
	for (const match of String(text || "").matchAll(/:(\d+)(?:-(\d+))?->/g)) {
		ports.add(match[2] ? `${match[1]}-${match[2]}` : match[1]);
	}
	if (!ports.size) return "";
	return `${ports.size === 1 ? "port" : "ports"} ${[...ports].join(", ")}`;
}
