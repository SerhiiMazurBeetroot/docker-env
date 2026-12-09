"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { IconClose } from "./Icons";
import useScrollLock from "./useScrollLock";

/*
 * Every dialog in the Web UI. It gives each one the same behaviour:
 *   - drawn over the page in a portal, on a dimmed backdrop (a click on it closes);
 *   - role="dialog", aria-modal, named by its title;
 *   - Escape closes; Tab and Shift+Tab stay inside it;
 *   - the first field (or the one with autoFocus) gets focus, and focus goes back to the
 *     button that opened it when it closes;
 *   - the page behind does not scroll.
 * Dialogs can stack (a confirm over Export): only the top one reacts to keys.
 *
 *   <Dialog open={open} onClose={close} title="Clone blog" subtitle="…" as="form" onSubmit={submit}>
 *     …fields…
 *     <DialogFooter><button className={BUTTON_CANCEL} …>Cancel</button> …</DialogFooter>
 *   </Dialog>
 *
 * `dismissable={false}` keeps it open on Escape and backdrop clicks (an upload running).
 * `bare` drops the title row and padding (the command palette draws its own).
 */

// Open dialogs, oldest first: keys go to the last one.
const stack = [];

const FOCUSABLE =
	'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export const BUTTON_PRIMARY =
	"inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3.5 text-sm font-semibold text-ink hover:brightness-110 disabled:opacity-50";
export const BUTTON_DANGER =
	"inline-flex h-9 items-center gap-1.5 rounded-lg border border-danger/50 bg-danger/15 px-3.5 text-sm font-semibold text-danger hover:bg-danger/25 disabled:opacity-50";
export const BUTTON_CANCEL = "rounded-lg px-3 py-1.5 text-sm text-muted hover:text-fg disabled:opacity-50";

const SIZES = { sm: "max-w-sm", md: "max-w-md", lg: "max-w-lg", xl: "max-w-xl" };

// The element Tab should move to from `current`, keeping focus inside `items`.
export function trapFocus(items, current, backwards) {
	if (!items.length) return null;
	const index = items.indexOf(current);
	if (index === -1) return backwards ? items[items.length - 1] : items[0];
	if (backwards && index === 0) return items[items.length - 1];
	if (!backwards && index === items.length - 1) return items[0];
	return null; // the browser's own move stays inside
}

export default function Dialog(props) {
	if (!props.open || typeof document === "undefined") return null;
	return createPortal(<DialogPanel {...props} />, document.body);
}

function DialogPanel({
	onClose,
	title,
	subtitle = null,
	size = "md",
	as = "div",
	onSubmit,
	dismissable = true,
	bare = false,
	placement = "center",
	label,
	className = "",
	children,
}) {
	const panel = useRef(null);
	const titleId = useId();
	const closeRef = useRef(onClose);
	const dismissRef = useRef(dismissable);

	useEffect(() => {
		closeRef.current = onClose;
		dismissRef.current = dismissable;
	});

	useScrollLock(true);

	useEffect(() => {
		const token = {};
		stack.push(token);
		const opener = document.activeElement;
		const node = panel.current;
		// autoFocus inside has already run; otherwise the first field, else the panel itself.
		if (node && !node.contains(document.activeElement)) {
			const first = node.querySelector("[autofocus]") || node.querySelector(FOCUSABLE);
			(first || node).focus();
		}

		function onKey(event) {
			if (stack[stack.length - 1] !== token) return;
			if (event.key === "Escape") {
				event.preventDefault();
				if (dismissRef.current) closeRef.current?.();
				return;
			}
			if (event.key === "Tab" && node) {
				const items = [...node.querySelectorAll(FOCUSABLE)].filter((item) => item.offsetParent !== null || item === document.activeElement);
				const next = trapFocus(items, document.activeElement, event.shiftKey);
				if (next) {
					event.preventDefault();
					next.focus();
				}
			}
		}
		document.addEventListener("keydown", onKey);
		return () => {
			document.removeEventListener("keydown", onKey);
			const at = stack.indexOf(token);
			if (at !== -1) stack.splice(at, 1);
			// Back to the button that opened it, if it is still on the page.
			if (opener && typeof opener.focus === "function" && document.contains(opener)) opener.focus();
		};
	}, []);

	const Panel = as;
	return (
		<div className={`fixed inset-0 z-50 flex justify-center p-4 ${placement === "top" ? "items-start pt-[12vh]" : "items-center"}`}>
			<button
				type="button"
				tabIndex={-1}
				aria-label="Close"
				className="absolute inset-0 bg-ink/70"
				onClick={() => dismissable && onClose?.()}
			/>
			<Panel
				ref={panel}
				role="dialog"
				aria-modal="true"
				aria-labelledby={title ? titleId : undefined}
				aria-label={title ? undefined : label}
				tabIndex={-1}
				onSubmit={onSubmit}
				className={`relative z-10 flex max-h-[calc(100vh-2rem)] w-full flex-col rounded-2xl border border-line bg-panel shadow-card outline-none ${SIZES[size] || SIZES.md} ${
					bare ? "overflow-hidden" : "p-5"
				} ${className}`}
			>
				{bare ? null : (
					<div className="mb-4 flex shrink-0 items-start justify-between gap-3">
						<div className="min-w-0">
							<h2 id={titleId} className="m-0 text-lg font-extrabold tracking-tight">
								{title}
							</h2>
							{subtitle ? <div className="m-0 mt-0.5 text-[13px] text-muted">{subtitle}</div> : null}
						</div>
						{dismissable ? (
							<button
								type="button"
								onClick={onClose}
								className="shrink-0 rounded-lg p-1.5 text-muted hover:bg-raised hover:text-fg"
								aria-label="Close"
							>
								<IconClose />
							</button>
						) : null}
					</div>
				)}
				{children}
			</Panel>
		</div>
	);
}

// The row of buttons at the bottom: Cancel, then the main action on the right.
export function DialogFooter({ children, className = "" }) {
	return <div className={`mt-5 flex shrink-0 flex-wrap items-center justify-end gap-2 ${className}`}>{children}</div>;
}

// A "do this?" question with Cancel and one action. Cancel has focus: Enter right away
// does nothing harmful.
export function ConfirmDialog({ open, title, message, confirmLabel = "OK", danger = false, onAnswer }) {
	const lines = Array.isArray(message) ? message : message ? [message] : [];
	return (
		<Dialog open={open} onClose={() => onAnswer(false)} title={title} size="md">
			{lines.length ? (
				<div className="grid gap-2 text-[13px] text-fg/90">
					{lines.map((line, index) => (
						<p key={index} className="m-0 whitespace-pre-line">
							{line}
						</p>
					))}
				</div>
			) : null}
			<DialogFooter>
				<button type="button" autoFocus onClick={() => onAnswer(false)} className={BUTTON_CANCEL}>
					Cancel
				</button>
				<button type="button" onClick={() => onAnswer(true)} className={danger ? BUTTON_DANGER : BUTTON_PRIMARY}>
					{confirmLabel}
				</button>
			</DialogFooter>
		</Dialog>
	);
}

/*
 * In place of window.confirm, styled and accessible:
 *   const [confirm, confirmDialog] = useConfirm();
 *   if (!(await confirm({ title: "Delete blog?", message: [...], confirmLabel: "Delete", danger: true }))) return;
 *   …render {confirmDialog} somewhere in the component.
 */
export function useConfirm() {
	const [ask, setAsk] = useState(null);
	const confirm = useCallback((options) => new Promise((resolve) => setAsk({ options, resolve })), []);
	const element = ask ? (
		<ConfirmDialog
			open
			{...ask.options}
			onAnswer={(ok) => {
				ask.resolve(ok);
				setAsk(null);
			}}
		/>
	) : null;
	return [confirm, element];
}
