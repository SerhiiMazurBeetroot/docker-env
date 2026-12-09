"use client";

import { useSyncExternalStore } from "react";

/*
 * A setting kept in the browser (localStorage), read with useSyncExternalStore: the
 * server render and hydration use `fallback`, then React switches to the saved value
 * without an effect. A change in one tab reaches the others (the "storage" event).
 *
 *   const density = createStoredValue({ read: readCardDensity, write: writeCardDensity, fallback: "comfortable" });
 *   const value = density.use();
 *   density.set("compact");
 *
 * read() may return a new object each call: the last value is kept while it is equal
 * (as JSON), so React sees the same snapshot until the setting really changes.
 */
export function createStoredValue({ read, write, fallback }) {
	const listeners = new Set();
	let last = fallback;
	let lastKey = JSON.stringify(fallback);

	function snapshot() {
		const value = read();
		const key = JSON.stringify(value);
		if (key !== lastKey) {
			lastKey = key;
			last = value;
		}
		return last;
	}

	function subscribe(listener) {
		listeners.add(listener);
		window.addEventListener("storage", listener);
		return () => {
			listeners.delete(listener);
			window.removeEventListener("storage", listener);
		};
	}

	return {
		use() {
			return useSyncExternalStore(subscribe, snapshot, () => fallback);
		},
		get: snapshot,
		set(next) {
			write(next);
			for (const listener of listeners) listener();
		},
	};
}
