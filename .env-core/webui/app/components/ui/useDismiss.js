"use client";

import { useEffect } from "react";

// Closes a dropdown on a click outside `ref` or on Escape, while `open` is true.
export default function useDismiss(open, ref, onClose) {
	useEffect(() => {
		if (!open) return undefined;
		function onPointer(event) {
			if (!ref.current?.contains(event.target)) onClose();
		}
		function onKey(event) {
			if (event.key === "Escape") onClose();
		}
		window.addEventListener("pointerdown", onPointer);
		window.addEventListener("keydown", onKey);
		return () => {
			window.removeEventListener("pointerdown", onPointer);
			window.removeEventListener("keydown", onKey);
		};
	}, [open, ref, onClose]);
}
