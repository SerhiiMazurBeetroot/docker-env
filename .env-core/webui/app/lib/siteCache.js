// Last answer per site page request, kept for this browser tab. A tab shows it at once
// when you come back, and the fresh answer replaces it a moment later.
const cache = new Map();

export function cachedSiteData(key) {
	return key ? cache.get(key) : undefined;
}

export function rememberSiteData(key, value) {
	if (key) cache.set(key, value);
}
