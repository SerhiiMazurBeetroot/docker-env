"use client";

import { useSyncExternalStore } from "react";

// The time, rounded down to the minute and updated once a minute: for "used 3 days ago"
// text that should not call Date.now() while rendering. 0 on the server.
function subscribe(listener) {
	const timer = window.setInterval(listener, 60 * 1000);
	return () => window.clearInterval(timer);
}

const minute = () => Math.floor(Date.now() / 60000) * 60000;

export default function useMinuteClock() {
	return useSyncExternalStore(subscribe, minute, () => 0);
}
