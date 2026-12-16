"use client";

import { createContext, useContext, useEffect, useMemo } from "react";
import { APPEARANCE_NAMES, APPEARANCE_SETTINGS, applyAppearance, normalizeAppearance, readAppearance, writeAppearance } from "../../lib/appearance";
import { createStoredValue } from "../../lib/storedValue";

// One stored value per setting (accent, motion, glow, sidebar): saved in this browser,
// shared between its tabs.
const STORES = Object.fromEntries(
	APPEARANCE_NAMES.map((name) => [
		name,
		createStoredValue({
			read: () => readAppearance(name),
			write: (next) => writeAppearance(name, next),
			fallback: APPEARANCE_SETTINGS[name].fallback,
		}),
	]),
);

const DEFAULTS = Object.fromEntries(APPEARANCE_NAMES.map((name) => [name, APPEARANCE_SETTINGS[name].fallback]));

const AppearanceContext = createContext({ ...DEFAULTS, setAppearance: () => {} });

/*
 * Keeps the <html> data-* attributes (data-accent, data-motion, data-glow, data-sidebar) in
 * step with the saved settings. The boot script in app/layout.js sets them before the first
 * paint; this takes over after hydration and on every change.
 */
export function AppearanceProvider({ children }) {
	const accent = STORES.accent.use();
	const motion = STORES.motion.use();
	const glow = STORES.glow.use();
	const sidebar = STORES.sidebar.use();

	useEffect(() => applyAppearance("accent", accent), [accent]);
	useEffect(() => applyAppearance("motion", motion), [motion]);
	useEffect(() => applyAppearance("glow", glow), [glow]);
	useEffect(() => applyAppearance("sidebar", sidebar), [sidebar]);

	const value = useMemo(
		() => ({
			accent,
			motion,
			glow,
			sidebar,
			setAppearance: (name, next) => STORES[name].set(normalizeAppearance(name, next)),
		}),
		[accent, motion, glow, sidebar],
	);

	return <AppearanceContext.Provider value={value}>{children}</AppearanceContext.Provider>;
}

export function useAppearance() {
	return useContext(AppearanceContext);
}
