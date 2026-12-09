"use client";

import { createContext, useContext, useMemo } from "react";
import { readConsoleAutoOpen, readConsoleAutoScroll, writeConsoleAutoOpen, writeConsoleAutoScroll } from "../../lib/consoleSettings";
import { createStoredValue } from "../../lib/storedValue";

const autoOpenSetting = createStoredValue({ read: readConsoleAutoOpen, write: writeConsoleAutoOpen, fallback: true });
const autoScrollSetting = createStoredValue({ read: readConsoleAutoScroll, write: writeConsoleAutoScroll, fallback: true });

// next: a value, or a function of the current value (like a state setter).
function setter(setting) {
	return (next) => setting.set(!!(typeof next === "function" ? next(setting.get()) : next));
}

const ConsoleSettingsContext = createContext({
	autoOpen: true,
	setAutoOpen: () => {},
	autoScroll: true,
	setAutoScroll: () => {},
});

export function ConsoleSettingsProvider({ children }) {
	const autoOpen = autoOpenSetting.use();
	const autoScroll = autoScrollSetting.use();

	const value = useMemo(
		() => ({
			autoOpen,
			setAutoOpen: setter(autoOpenSetting),
			autoScroll,
			setAutoScroll: setter(autoScrollSetting),
		}),
		[autoOpen, autoScroll],
	);

	return <ConsoleSettingsContext.Provider value={value}>{children}</ConsoleSettingsContext.Provider>;
}

export function useConsoleSettings() {
	return useContext(ConsoleSettingsContext);
}
