'use client';

/**
 * Calendar zoom, being tested live (the team hasn't decided yet):
 * - "Fit day" (default): the whole 8 AM-11 PM grid fits the window height, so the hour
 *   height is the available height / 15 and nothing scrolls inside the calendar. On windows
 *   too short for 26px hours (MIN_FIT_HOUR_PX) it switches to 44px hours and scrolls inside
 *   instead, with a little hysteresis so it does not flip back and forth.
 * - "Comfortable": at least 44px per hour; the grid scrolls inside its own box under a
 *   sticky day header.
 * The choice is remembered in localStorage (when available).
 */
import {
	type CSSProperties,
	type FC,
	type RefObject,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from 'react';

import { Bars3Icon, MagnifyingGlassPlusIcon } from '@heroicons/react/16/solid';

import {
	DAY_HEADER_PX,
	HOURS_SHOWN,
	type CalendarZoom,
	gridPxToMinutes,
	initialScrollMinutes,
	minutesToGridPx,
	zoomHeights,
} from '@/utils/calendarZoom';

const STORAGE_KEY = 'hoagieplan.calendarZoom';
// Space kept under the calendar: the same as its side gutter (pr-2, 8px), so it sits evenly
// in the window and the page itself never scrolls
const BOTTOM_GAP_PX = 8;

function readStoredZoom(): CalendarZoom {
	try {
		const value = window.localStorage.getItem(STORAGE_KEY);
		return value === 'comfortable' ? 'comfortable' : 'fit';
	} catch {
		return 'fit';
	}
}

function storeZoom(zoom: CalendarZoom) {
	try {
		window.localStorage.setItem(STORAGE_KEY, zoom);
	} catch {
		// Private mode or blocked storage: the choice just isn't remembered
	}
}

/**
 * Zoom state plus the measured height of the calendar box. The box runs from `boxRef`'s
 * top to the bottom of the window; it is published as --calendar-height on the page root
 * so the sidebar can match it. Returns the CSS variables for the calendar wrapper.
 */
export function useCalendarZoom(
	boxRef: RefObject<HTMLElement | null>,
	scrollRef: RefObject<HTMLElement | null>,
	firstClassMinutes: number | null
) {
	const [zoom, setZoomState] = useState<CalendarZoom>('fit');
	const [available, setAvailable] = useState<number | null>(null);

	useEffect(() => {
		setZoomState(readStoredZoom());
	}, []);

	useEffect(() => {
		const measure = () => {
			const box = boxRef.current;
			if (!box) {
				return;
			}
			// From the grid box's actual top (below the nav, semester row and zoom control) to
			// the bottom of the window
			const top = box.getBoundingClientRect().top + window.scrollY;
			setAvailable(Math.floor(window.innerHeight - top - BOTTOM_GAP_PX));
		};
		measure();
		window.addEventListener('resize', measure);
		// Content above the calendar can change height without a window resize (the nav or
		// semester row wrapping, fonts loading); the page body resizes when it does
		const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
		observer?.observe(document.body);
		return () => {
			window.removeEventListener('resize', measure);
			observer?.disconnect();
		};
	}, [boxRef]);

	// Hysteresis: once Fit day scrolls inside, it needs a little more room to fit again.
	// Only within one zoom: switching zoom starts fresh, like a reload would.
	const lastLayout = useRef({ zoom, scrolling: false });
	const wasScrolling = lastLayout.current.zoom === zoom && lastLayout.current.scrolling;
	const heights = available === null ? null : zoomHeights(available, zoom, wasScrolling);
	const boxHeight = heights?.box ?? null;
	const gridHeight = heights?.grid ?? null;
	const scrollsInside = heights?.scrollsInside ?? false;
	useEffect(() => {
		lastLayout.current = { zoom, scrolling: scrollsInside };
	}, [zoom, scrollsInside]);

	// Inner scrolling keeps its place by time, not pixels: remember the time at the top of
	// the scroll box, and restore it whenever the grid height changes
	const anchorMinutes = useRef<number | null>(null);
	useEffect(() => {
		const scroller = scrollRef.current;
		if (!scroller || gridHeight === null) {
			return;
		}
		const onScroll = () => {
			anchorMinutes.current = gridPxToMinutes(scroller.scrollTop + DAY_HEADER_PX, gridHeight);
		};
		scroller.addEventListener('scroll', onScroll, { passive: true });
		return () => scroller.removeEventListener('scroll', onScroll);
	}, [scrollRef, gridHeight]);

	useLayoutEffect(() => {
		const scroller = scrollRef.current;
		if (!scroller || gridHeight === null) {
			return;
		}
		if (!scrollsInside) {
			anchorMinutes.current = null;
			scroller.scrollTop = 0;
			return;
		}
		// First time it scrolls: open just before the first class
		const minutes = anchorMinutes.current ?? initialScrollMinutes(firstClassMinutes);
		scroller.scrollTop = Math.max(0, minutesToGridPx(minutes, gridHeight) - DAY_HEADER_PX);
		anchorMinutes.current = minutes;
		// firstClassMinutes only matters the first time; adding a class must not jump the view
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [scrollRef, gridHeight, scrollsInside]);

	// The sidebar sits outside the calendar, so share the height through the page root
	useEffect(() => {
		if (boxHeight === null) {
			return;
		}
		const root = document.documentElement;
		root.style.setProperty('--calendar-height', `${boxHeight}px`);
		return () => {
			root.style.removeProperty('--calendar-height');
		};
	}, [boxHeight]);

	const setZoom = (next: CalendarZoom) => {
		setZoomState(next);
		storeZoom(next);
	};

	const style =
		heights === null
			? undefined
			: ({
					'--calendar-height': `${heights.box}px`,
					'--calendar-grid-height': `${heights.grid}px`,
				} as CSSProperties);

	// The hour height actually drawn: card text shows more or fewer lines by it
	const hourPx = gridHeight === null ? null : (gridHeight - DAY_HEADER_PX) / HOURS_SHOWN;

	return { zoom, setZoom, style, hourPx };
}

interface CalendarZoomControlProps {
	zoom: CalendarZoom;
	onChange: (zoom: CalendarZoom) => void;
}

/**
 * Segmented control, "Full day" / "Zoomed". The selected segment is solid app blue with white
 * text (6.6:1, and 6.6:1 against the white track, WCAG 1.4.11); the track has a #64748b
 * outline (4.8:1 against the page). Unselected text #334155 is 10.4:1 on white.
 */
export const CalendarZoomControl: FC<CalendarZoomControlProps> = ({ zoom, onChange }) => {
	const option = (value: CalendarZoom, label: string, hint: string, Icon: typeof Bars3Icon) => (
		<button
			type='button'
			aria-pressed={zoom === value}
			title={hint}
			onClick={() => onChange(value)}
			className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#093e70] ${
				zoom === value
					? 'bg-[#2952cc] font-semibold text-white'
					: 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
			}`}
		>
			<Icon className='h-3.5 w-3.5' aria-hidden='true' />
			{label}
		</button>
	);

	return (
		<div
			role='group'
			aria-label='Calendar zoom'
			className='flex shrink-0 gap-0.5 rounded-lg border border-slate-500 bg-white p-0.5'
		>
			{option('fit', 'Full day', 'Fit the whole day (8 AM–11 PM), no scrolling', Bars3Icon)}
			{option(
				'comfortable',
				'Zoomed',
				'Bigger blocks; scroll inside the calendar',
				MagnifyingGlassPlusIcon
			)}
		</div>
	);
};
