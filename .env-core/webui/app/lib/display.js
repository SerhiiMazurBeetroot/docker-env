export const DISPLAY_STORAGE_KEY = "docker-env-card-density";
export const DISPLAY_OPTIONS = ["comfortable", "compact", "grid"];

export function readCardDensity() {
	try {
		const value = localStorage.getItem(DISPLAY_STORAGE_KEY);
		if (DISPLAY_OPTIONS.includes(value)) return value;
	} catch (err) {
		// ignore
	}
	return "comfortable";
}

export function writeCardDensity(density) {
	try {
		localStorage.setItem(DISPLAY_STORAGE_KEY, DISPLAY_OPTIONS.includes(density) ? density : "comfortable");
	} catch (err) {
		// ignore
	}
}

// "Group by type" on the Sites page. Off by default: with a few sites, one grid is easier to scan.
export const GROUP_STORAGE_KEY = "docker-env-group-by-type";

export function readGroupByType() {
	try {
		return localStorage.getItem(GROUP_STORAGE_KEY) === "1";
	} catch (err) {
		return false;
	}
}

export function writeGroupByType(enabled) {
	try {
		localStorage.setItem(GROUP_STORAGE_KEY, enabled ? "1" : "0");
	} catch (err) {
		// ignore
	}
}
