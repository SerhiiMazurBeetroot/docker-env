// CPU and memory limits per site: labels, and checking a change. Browser-safe;
// lib/cli/limits.js uses it too. The values are the shell's (sh/project/tools/limits/limits.sh).

export function cpusLabel(value) {
	if (!value) return "No limit";
	return Number(value) <= 1 ? `${value} CPU` : `${value} CPUs`;
}

export function memoryLabel(value) {
	const match = String(value || "").match(/^(\d+)([mg])$/);
	return match ? `${match[1]} ${match[2] === "g" ? "GB" : "MB"}` : "No limit";
}

const PATTERNS = { cpus: /^\d{1,3}(\.\d{1,2})?$/, memory: /^\d{1,6}[mg]$/ };

// { cpus: "2", memory: "none" } → ["cpus=2", "memory=none"], or null when a value is not
// valid or there is nothing to change.
export function limitChanges(body) {
	const args = [];
	for (const [key, pattern] of Object.entries(PATTERNS)) {
		const value = body?.[key];
		if (value === undefined) continue;
		if (typeof value !== "string" || (value !== "none" && !pattern.test(value))) return null;
		args.push(`${key}=${value}`);
	}
	return args.length ? args : null;
}

// The choices for a select, with the current value kept when it is not one of them.
export function limitChoices(choices, current) {
	const list = Array.isArray(choices) ? choices : [];
	return ["", ...(current && !list.includes(current) ? [current] : []), ...list];
}

// Should the site's use stand out (amber on cards)? Without a memory limit a container's
// ceiling is all of Docker's memory, and a quarter of that is a lot. With one, a site is
// meant to use much of it: only a container close to its limit counts.
export function highUse({ cpu, mem, memPerc, containerPerc, limited }) {
	return mem >= 1.2 * 1024 ** 3 || cpu >= 80 || (limited ? containerPerc >= 90 : memPerc >= 25);
}
