// Extra services per site: checking a change. Browser-safe; lib/cli/services.js uses it too.
// The services are the shell's (sh/project/tools/services/services.sh), which checks the name.

// { service: "minio", on: true } → ["minio", "on"], or null when it is not valid.
export function serviceChange(body) {
	const { service, on } = body || {};
	if (typeof service !== "string" || !/^[a-z][a-z0-9-]{0,30}$/.test(service) || typeof on !== "boolean") return null;
	return [service, on ? "on" : "off"];
}
