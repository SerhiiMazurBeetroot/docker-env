// Xdebug per site: which site types have it, and reading XDEBUG_MODE from a site's .env.
// Browser-safe; lib/cli/xdebug.js and lib/listSnapshot.js use it too.

// PHP site types (XDEBUG_TYPES in sh/project/tools/xdebug/xdebug.sh).
export const XDEBUG_TYPES = new Set(["wordpress", "projects", "bedrock", "php", "laravel", "wordpress_nextjs"]);

export function xdebugSupported(type) {
	return XDEBUG_TYPES.has(String(type || ""));
}

// True unless XDEBUG_MODE is missing, empty or "off" (same as xdebug_mode_saved).
export function xdebugOnInEnv(text) {
	const match = String(text || "").match(/^XDEBUG_MODE=(.*)$/m);
	const value = (match?.[1] || "").trim().replace(/^(['"])(.*)\1$/, "$2");
	return Boolean(value) && value !== "off";
}
