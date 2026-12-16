/*
 * Appearance settings kept in this browser, next to the theme (theme.js): each one is a
 * localStorage key and a data-* attribute on <html> that globals.css and the `narrow:`
 * Tailwind variant read. The attribute is left off while the setting is at its default, so
 * the page without any saved choice looks exactly as before.
 *
 * appearanceBootScript() sets the attributes before the first paint (app/layout.js), so a
 * reload never flashes the default accent or the full sidebar.
 */
export const APPEARANCE_SETTINGS = {
	// Accent colour; "theme" keeps each theme's own. Green, pink and amber are left out:
	// they are the ok / danger / warn status colours in at least one theme.
	accent: { key: "docker-env-accent", attribute: "data-accent", options: ["theme", "cyan", "blue", "violet"], fallback: "theme" },
	// "system" follows the OS (prefers-reduced-motion); "reduce" stops animations regardless.
	motion: { key: "docker-env-motion", attribute: "data-motion", options: ["system", "reduce"], fallback: "system" },
	// Neon glows: shadows around LEDs, running cards, the logo and the active nav item.
	glow: { key: "docker-env-glow", attribute: "data-glow", options: ["on", "off"], fallback: "on" },
	// Desktop sidebar: full (icons and labels) or narrow (icons only). Phones keep the top bar.
	sidebar: { key: "docker-env-sidebar", attribute: "data-sidebar", options: ["full", "narrow"], fallback: "full" },
};

export const APPEARANCE_NAMES = Object.keys(APPEARANCE_SETTINGS);

function setting(name) {
	if (!Object.hasOwn(APPEARANCE_SETTINGS, name)) throw new Error(`Unknown appearance setting: ${name}`);
	return APPEARANCE_SETTINGS[name];
}

// The value itself when it is one of the setting's options, otherwise its default.
export function normalizeAppearance(name, value) {
	const { options, fallback } = setting(name);
	return options.includes(value) ? value : fallback;
}

export function readAppearance(name) {
	try {
		return normalizeAppearance(name, localStorage.getItem(setting(name).key));
	} catch {
		return setting(name).fallback;
	}
}

export function writeAppearance(name, value) {
	try {
		localStorage.setItem(setting(name).key, normalizeAppearance(name, value));
	} catch {
		// private mode: the change still applies for this visit
	}
}

// Sets the setting's attribute on <html>, or removes it at the default.
export function applyAppearance(name, value, root = typeof document === "undefined" ? null : document.documentElement) {
	if (!root) return;
	const { attribute, fallback } = setting(name);
	const next = normalizeAppearance(name, value);
	if (next === fallback) root.removeAttribute(attribute);
	else root.setAttribute(attribute, next);
}

// Inline script for <head>: the same as applyAppearance for every saved setting, in plain ES5.
export function appearanceBootScript() {
	const table = JSON.stringify(
		APPEARANCE_NAMES.map((name) => {
			const { key, attribute, options, fallback } = APPEARANCE_SETTINGS[name];
			return [key, attribute, options, fallback];
		}),
	);
	return `(function(){try{var s=${table};for(var i=0;i<s.length;i++){var v=localStorage.getItem(s[i][0]);if(v&&v!==s[i][3]&&s[i][2].indexOf(v)!==-1)document.documentElement.setAttribute(s[i][1],v);}}catch(e){}})();`;
}
