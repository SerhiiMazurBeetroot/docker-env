"use client";

import { createContext, useContext, useEffect, useMemo, useSyncExternalStore } from "react";
import { DEFAULT_THEME, THEME_STORAGE_KEY, applyResolvedTheme, readThemePreference, resolvedTheme } from "../../lib/theme";
import { createStoredValue } from "../../lib/storedValue";

const preferenceSetting = createStoredValue({
	read: readThemePreference,
	write: (next) => {
		try {
			localStorage.setItem(THEME_STORAGE_KEY, next);
		} catch {
			// private mode: the theme still changes for this visit
		}
	},
	fallback: DEFAULT_THEME,
});

// The system's light or dark choice, for the "auto" theme.
const DARK_QUERY = "(prefers-color-scheme: dark)";
function subscribeSystemTheme(listener) {
	const media = window.matchMedia(DARK_QUERY);
	media.addEventListener("change", listener);
	return () => media.removeEventListener("change", listener);
}
const systemDark = () => window.matchMedia(DARK_QUERY).matches;

const ThemeContext = createContext({
	preference: DEFAULT_THEME,
	theme: DEFAULT_THEME,
	setPreference: () => {},
});

export function ThemeProvider({ children }) {
	const preference = preferenceSetting.use();
	const dark = useSyncExternalStore(subscribeSystemTheme, systemDark, () => true);
	const theme = preference === "auto" ? (dark ? "dark" : "light") : resolvedTheme(preference);

	useEffect(() => {
		applyResolvedTheme(theme);
	}, [theme]);

	const value = useMemo(() => ({ preference, theme, setPreference: (next) => preferenceSetting.set(next) }), [preference, theme]);

	return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
	return useContext(ThemeContext);
}
