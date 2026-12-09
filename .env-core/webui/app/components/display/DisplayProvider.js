"use client";

import { createContext, useContext, useMemo } from "react";
import { readCardDensity, writeCardDensity, readGroupByType, writeGroupByType, DISPLAY_OPTIONS } from "../../lib/display";
import { createStoredValue } from "../../lib/storedValue";

const densitySetting = createStoredValue({ read: readCardDensity, write: writeCardDensity, fallback: "comfortable" });
const groupSetting = createStoredValue({ read: readGroupByType, write: writeGroupByType, fallback: false });

const DisplayContext = createContext({
	density: "comfortable",
	setDensity: () => {},
	groupByType: false,
	setGroupByType: () => {},
});

export function DisplayProvider({ children }) {
	const density = densitySetting.use();
	const groupByType = groupSetting.use();

	const value = useMemo(
		() => ({
			density,
			setDensity: (next) => densitySetting.set(DISPLAY_OPTIONS.includes(next) ? next : "comfortable"),
			groupByType,
			setGroupByType: (next) => groupSetting.set(!!next),
		}),
		[density, groupByType],
	);

	return <DisplayContext.Provider value={value}>{children}</DisplayContext.Provider>;
}

export function useDisplay() {
	return useContext(DisplayContext);
}
