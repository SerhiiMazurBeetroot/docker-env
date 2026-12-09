"use client";

import { createContext, useContext, useMemo } from "react";
import {
	readCardDensity,
	writeCardDensity,
	readExpandAll,
	writeExpandAll,
	readGroupByType,
	writeGroupByType,
	DISPLAY_OPTIONS,
} from "../../lib/display";
import { createStoredValue } from "../../lib/storedValue";

const densitySetting = createStoredValue({ read: readCardDensity, write: writeCardDensity, fallback: "comfortable" });
// Expanded or not is kept per layout: comfortable cards open, compact rows closed by default.
const expandWideSetting = createStoredValue({
	read: () => readExpandAll("comfortable"),
	write: (value) => writeExpandAll(value, "comfortable"),
	fallback: true,
});
const expandCompactSetting = createStoredValue({
	read: () => readExpandAll("compact"),
	write: (value) => writeExpandAll(value, "compact"),
	fallback: false,
});
const groupSetting = createStoredValue({ read: readGroupByType, write: writeGroupByType, fallback: false });

const DisplayContext = createContext({
	density: "comfortable",
	setDensity: () => {},
	expandAll: true,
	setExpandAll: () => {},
	groupByType: false,
	setGroupByType: () => {},
});

export function DisplayProvider({ children }) {
	const density = densitySetting.use();
	const expandWide = expandWideSetting.use();
	const expandCompact = expandCompactSetting.use();
	const groupByType = groupSetting.use();
	const expandAll = density === "compact" ? expandCompact : expandWide;

	const value = useMemo(
		() => ({
			density,
			setDensity: (next) => densitySetting.set(DISPLAY_OPTIONS.includes(next) ? next : "comfortable"),
			expandAll,
			setExpandAll: (next) => (density === "compact" ? expandCompactSetting : expandWideSetting).set(!!next),
			groupByType,
			setGroupByType: (next) => groupSetting.set(!!next),
		}),
		[density, expandAll, groupByType],
	);

	return <DisplayContext.Provider value={value}>{children}</DisplayContext.Provider>;
}

export function useDisplay() {
	return useContext(DisplayContext);
}
