import {
	type FC,
	type KeyboardEvent as ReactKeyboardEvent,
	type ReactNode,
	type RefObject,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from 'react';

import { createPortal } from 'react-dom';

import { type ModalProps } from '@/types';

const FOCUSABLE =
	'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Visible and not inert (an inert control can't take focus, so the Tab trap must skip it)
function focusables(root: HTMLElement): HTMLElement[] {
	return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
		(element) => element.getClientRects().length > 0 && !element.closest('[inert]')
	);
}

/**
 * What every dialog here does with the keyboard: focus moves into it when it opens (to an
 * autoFocus element or the first text field, else the first control), Tab and Shift+Tab stay
 * inside it, Esc closes it when it can be closed, and focus goes back to where it was when it
 * closes.
 */
function useDialogFocus(
	ref: RefObject<HTMLElement | null>,
	onClose?: () => void,
	// Focus the dialog box itself first (its buttons may be disabled until something is chosen)
	focusDialog = false,
	// Keep Tab inside (modal dialogs). A side panel next to the page lets focus leave
	trap = true
) {
	// The latest onClose, without re-running the effect (that would move focus again)
	const onCloseRef = useRef(onClose);
	useEffect(() => {
		onCloseRef.current = onClose;
	}, [onClose]);

	useEffect(() => {
		const dialog = ref.current;
		if (!dialog) {
			return;
		}
		const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
		if (focusDialog && !dialog.contains(document.activeElement)) {
			dialog.focus({ preventScroll: true });
		} else if (!dialog.contains(document.activeElement)) {
			// Only visible controls (a hidden file input can't take focus)
			const visible = focusables(dialog);
			const first =
				dialog.querySelector<HTMLElement>('[autofocus]') ??
				visible.find((element) => element.matches('input:not([type="file"]), textarea')) ??
				visible[0];
			(first ?? dialog).focus({ preventScroll: true });
		}

		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === 'Escape' && onCloseRef.current && !event.defaultPrevented) {
				event.preventDefault();
				onCloseRef.current();
				return;
			}
			if (event.key !== 'Tab' || !trap) {
				return;
			}
			const items = focusables(dialog);
			if (items.length === 0) {
				event.preventDefault();
				dialog.focus();
				return;
			}
			const first = items[0];
			const last = items[items.length - 1];
			const active = document.activeElement;
			const inside = dialog.contains(active);
			if (!inside) {
				// A popup portaled out of the dialog (an Autocomplete list) keeps its own focus
				if (active && active !== document.body && active.closest('[role="presentation"]')) {
					return;
				}
				event.preventDefault();
				first.focus();
			} else if (event.shiftKey && (active === first || active === dialog)) {
				event.preventDefault();
				last.focus();
			} else if (!event.shiftKey && active === last) {
				event.preventDefault();
				first.focus();
			}
		};
		document.addEventListener('keydown', onKeyDown);
		return () => {
			document.removeEventListener('keydown', onKeyDown);
			if (opener?.isConnected) {
				opener.focus({ preventScroll: true });
			}
		};
	}, [ref, focusDialog, trap]);
}

// The page behind every dialog
const Backdrop: FC = () => (
	<div className='modal-backdrop fixed inset-0 z-50 bg-black bg-opacity-30 backdrop-blur-sm' />
);

// Centered while the dialog fits; when it is taller than the window it starts at the top and
// the overlay scrolls, so its title is never off screen (m-auto inside a flex box, not
// items-center, which would push the top out of reach)
const OVERLAY = 'modal-entrance fixed inset-0 z-50 flex overflow-y-auto p-4';

export const Modal: FC<ModalProps> = ({ children, className = '', onClose, label }) => {
	const dialogRef = useRef<HTMLDivElement>(null);
	useDialogFocus(dialogRef, onClose);
	return createPortal(
		<>
			<Backdrop />
			<div className={OVERLAY} onClick={onClose}>
				<div
					ref={dialogRef}
					role='dialog'
					aria-modal
					aria-label={label}
					tabIndex={-1}
					className={`hp-dialog m-auto w-2/3 max-w-2xl rounded-xl border border-gray-400 bg-white p-8 shadow-2xl outline-none ${className}`}
					onClick={(e) => e.stopPropagation()}
				>
					{children}
				</div>
			</div>
		</>,
		document.body
	);
};

// Room between the panel and the column it opens beside, the site header (6px strip + 52px nav) and the
// window's edges
const PANEL_GAP = 8;
const NAV_BOTTOM_PX = 58;
const PANEL_EDGE = 12;
const PANEL_WIDTH = 560;

/**
 * Search filters as a panel beside the search column (where a course's details open), not a
 * modal: no backdrop, focus may leave it, and the page stays usable, so the calendar or the
 * plan can be checked while filters are set. It closes only through its own buttons and keys (an
 * outside click would lose unsaved changes). Esc and Enter go to onKeyDown, so they act only
 * while focus is inside it.
 */
export const FilterPanel: FC<{
	children: ReactNode;
	// The element the panel opens beside (the calendar sidebar, the dashboard search column)
	getAnchor: () => Element | null | undefined;
	onKeyDown: (event: ReactKeyboardEvent<HTMLDivElement>) => void;
}> = ({ children, getAnchor, onKeyDown }) => {
	const panelRef = useRef<HTMLDivElement>(null);
	useDialogFocus(panelRef, undefined, false, false);
	const [place, setPlace] = useState({ top: NAV_BOTTOM_PX + PANEL_GAP, left: PANEL_EDGE });

	// Beside the anchor, below the site header; where there is no room beside it (phones, where
	// the sidebar is full width), at the window's left edge, over it
	useLayoutEffect(() => {
		const update = () => {
			const rect = getAnchor()?.getBoundingClientRect();
			if (!rect) {
				return;
			}
			const width = Math.min(PANEL_WIDTH, window.innerWidth - PANEL_EDGE * 2);
			const beside = rect.right + PANEL_GAP;
			setPlace({
				top: Math.max(NAV_BOTTOM_PX + PANEL_GAP, rect.top),
				left: beside + width <= window.innerWidth - PANEL_EDGE ? beside : PANEL_EDGE,
			});
		};
		update();
		window.addEventListener('resize', update);
		window.addEventListener('scroll', update, true);
		return () => {
			window.removeEventListener('resize', update);
			window.removeEventListener('scroll', update, true);
		};
	}, [getAnchor]);

	return createPortal(
		<div
			ref={panelRef}
			role='dialog'
			aria-label='Search filters'
			tabIndex={-1}
			onKeyDown={onKeyDown}
			className='hp-dialog modal-entrance fixed z-50 overflow-y-auto rounded-xl border border-gray-400 bg-white px-6 pt-6 shadow-2xl outline-none'
			style={{
				top: place.top,
				left: place.left,
				width: `min(${PANEL_WIDTH}px, calc(100vw - ${PANEL_EDGE * 2}px))`,
				maxHeight: `calc(100vh - ${place.top + PANEL_EDGE}px)`,
			}}
		>
			{children}
		</div>,
		document.body
	);
};

// The tutorial and the transcript upload: their own box styles, the same dialog behavior
export const TutorialModal: FC<ModalProps> = ({ children, onClose, label }) => {
	const dialogRef = useRef<HTMLDivElement>(null);
	useDialogFocus(dialogRef, onClose, true);
	return createPortal(
		<>
			{/* TODO: Need an equivalent fade out animation when 'Close' is pressed */}
			<Backdrop />
			<div className={OVERLAY} onClick={onClose}>
				<div
					ref={dialogRef}
					role='dialog'
					aria-modal
					aria-label={label}
					tabIndex={-1}
					className='m-auto outline-none'
					onClick={(e) => e.stopPropagation()}
				>
					{children}
				</div>
			</div>
		</>,
		document.body
	);
};
