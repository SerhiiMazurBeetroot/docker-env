"use client";

import { createContext, useContext, useMemo } from "react";
import { DEFAULT_LOG_SETTINGS, readLogSettings, writeLogSettings } from "../../lib/logSettings";
import { createStoredValue } from "../../lib/storedValue";

const logSetting = createStoredValue({ read: readLogSettings, write: writeLogSettings, fallback: DEFAULT_LOG_SETTINGS });

const LogSettingsContext = createContext({
	settings: DEFAULT_LOG_SETTINGS,
	setSettings: () => {},
});

export function LogSettingsProvider({ children }) {
	const settings = logSetting.use();

	const value = useMemo(
		() => ({
			settings,
			// next: the settings, or a function of the current ones (like a state setter).
			setSettings: (next) => logSetting.set(typeof next === "function" ? next(logSetting.get()) : next),
		}),
		[settings],
	);

	return <LogSettingsContext.Provider value={value}>{children}</LogSettingsContext.Provider>;
}

export function useLogSettings() {
	return useContext(LogSettingsContext);
}
