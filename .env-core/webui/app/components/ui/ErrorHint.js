"use client";

import { useEffect, useId, useRef, useState } from "react";
import { IconWarn } from "./Icons";

/*
 * A small red warning icon that reveals the last failure on hover or keyboard focus.
 * A click pins it open (touch screens have no hover); Escape or a click elsewhere closes it.
 * Keeps the card height steady instead of a red box that grows with the message.
 */
export default function ErrorHint({ label, message }) {
	const [pinned, setPinned] = useState(false);
	const root = useRef(null);
	const tip = useRef(null);
	const tipId = useId();

	// The tip opens at the icon and grows right: cap it at the room left on the screen,
	// so an icon far from the left edge does not push it past a phone's width.
	function fit() {
		if (!root.current || !tip.current) return;
		const room = window.innerWidth - root.current.getBoundingClientRect().left - 12;
		tip.current.style.maxWidth = `${Math.max(160, Math.min(320, room))}px`;
	}

	useEffect(() => {
		fit();
		window.addEventListener("resize", fit);
		return () => window.removeEventListener("resize", fit);
	}, [message]);

	useEffect(() => {
		if (!pinned) return undefined;
		function onPointer(event) {
			if (!root.current?.contains(event.target)) setPinned(false);
		}
		function onKey(event) {
			if (event.key === "Escape") setPinned(false);
		}
		window.addEventListener("pointerdown", onPointer);
		window.addEventListener("keydown", onKey);
		return () => {
			window.removeEventListener("pointerdown", onPointer);
			window.removeEventListener("keydown", onKey);
		};
	}, [pinned]);

	if (!message) return null;

	return (
		<span ref={root} onPointerEnter={fit} onFocus={fit} className="group/err relative inline-flex shrink-0">
			<button
				type="button"
				onClick={() => setPinned((value) => !value)}
				aria-label={`${label}: ${message}`}
				aria-describedby={tipId}
				aria-expanded={pinned}
				className="inline-flex h-5 w-5 items-center justify-center rounded-md text-danger hover:bg-danger/15 focus-visible:bg-danger/15 focus-visible:outline-none"
			>
				<IconWarn />
			</button>
			<span
				ref={tip}
				id={tipId}
				role="tooltip"
				className={`absolute left-0 top-full z-30 mt-1.5 w-max max-w-[min(20rem,80vw)] whitespace-pre-wrap break-words rounded-lg border border-danger/40 bg-panel px-3 py-2 text-left text-[12px] font-normal normal-case leading-snug text-fg shadow-card transition ${
					pinned
						? "visible opacity-100"
						: "invisible opacity-0 group-focus-within/err:visible group-focus-within/err:opacity-100 group-hover/err:visible group-hover/err:opacity-100"
				}`}
			>
				<span className="mb-0.5 block font-semibold text-danger">{label}</span>
				{message}
			</span>
		</span>
	);
}
