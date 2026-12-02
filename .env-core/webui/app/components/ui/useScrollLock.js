"use client";

import { useEffect } from "react";

// Keeps the page behind a modal from scrolling while `locked` is true.
// The page scrolls on <html>; its scrollbar width becomes padding so nothing shifts sideways.
export default function useScrollLock(locked) {
	useEffect(() => {
		if (!locked || typeof document === "undefined") return undefined;
		const root = document.documentElement;
		const scrollbar = window.innerWidth - root.clientWidth;
		const saved = { overflow: root.style.overflow, paddingRight: root.style.paddingRight };
		root.style.overflow = "hidden";
		if (scrollbar > 0) root.style.paddingRight = `${scrollbar}px`;
		return () => {
			root.style.overflow = saved.overflow;
			root.style.paddingRight = saved.paddingRight;
		};
	}, [locked]);
}
