'use client';

// Calendar zoom: "Full day" fits 8 AM-11 PM in the window (scrolling inside only in the
// phone/short layout, see utils/calendarZoom.ts); "Zoomed" has hours 1.5 times as tall (56px
// at least) and scrolls inside under the sticky day header. The choice is remembered in localStorage.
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
	SHORT_LAYOUT_QUERY,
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

// Storage can be blocked (private mode): then the choice just isn't remembered
function storage<T>(access: (store: Storage) => T, fallback: T): T {
	try {
		return access(window.localStorage);
	} catch {
		return fallback;
	}
}

// Zoom state plus the calendar box height (from `boxRef`'s top to the window bottom), also
// published as --calendar-height on the page root so the sidebar can match it
export function useCalendarZoom(
	boxRef: RefObject<HTMLElement | null>,
	scrollRef: RefObject<HTMLElement | null>,
	firstClassMinutes: number | null
) {
	const [zoom, setZoomState] = useState<CalendarZoom>('fit');
	const [available, setAvailable] = useState<number | null>(null);
	// The phone/short layout keeps the earlier Full day rule (utils/calendarZoom.ts)
	const [shortLayout, setShortLayout] = useState(false);

	useEffect(() => {
		setZoomState(
			storage((store) => store.getItem(STORAGE_KEY), null) === 'comfortable' ? 'comfortable' : 'fit'
		);
	}, []);

	useEffect(() => {
		const measure = () => {
			const box = boxRef.current;
			if (!box) {
				return;
			}
			const top = box.getBoundingClientRect().top + window.scrollY;
			setAvailable(Math.floor(window.innerHeight - top - BOTTOM_GAP_PX));
			setShortLayout(
				typeof window.matchMedia === 'function' && window.matchMedia(SHORT_LAYOUT_QUERY).matches
			);
		};
		measure();
		window.addEventListener('resize', measure);
		// Content above can change height without a window resize (wrapping, fonts loading)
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
	const heights =
		available === null ? null : zoomHeights(available, zoom, wasScrolling, shortLayout);
	const boxHeight = heights?.box ?? null;
	const gridHeight = heights?.grid ?? null;
	const scrollsInside = heights?.scrollsInside ?? false;
	useEffect(() => {
		lastLayout.current = { zoom, scrolling: scrollsInside };
	}, [zoom, scrollsInside]);

	// Inner scrolling keeps its place by time, not pixels: remember the time at the top of
	// the scroll box, and restore it whenever the grid height changes (a window resize) or the
	// grid scrolls again (back from Full day to Zoomed). Full day, which does not scroll, leaves
	// the remembered time alone.
	const anchorMinutes = useRef<number | null>(null);
	// Set at layout time, so a scroll event that arrives before the listener is replaced (going
	// back to the top for Full day, or a resized grid) is read against the grid now drawn
	const scrollingInside = useRef(false);
	const drawnGridHeight = useRef<number | null>(null);
	useEffect(() => {
		const scroller = scrollRef.current;
		if (!scroller || gridHeight === null || !scrollsInside) {
			return;
		}
		const onScroll = () => {
			if (!scrollingInside.current || drawnGridHeight.current === null) {
				return;
			}
			anchorMinutes.current = gridPxToMinutes(
				scroller.scrollTop + DAY_HEADER_PX,
				drawnGridHeight.current
			);
		};
		scroller.addEventListener('scroll', onScroll, { passive: true });
		return () => scroller.removeEventListener('scroll', onScroll);
	}, [scrollRef, gridHeight, scrollsInside]);

	useLayoutEffect(() => {
		const scroller = scrollRef.current;
		scrollingInside.current = scrollsInside;
		drawnGridHeight.current = gridHeight;
		if (!scroller || gridHeight === null) {
			return;
		}
		if (!scrollsInside) {
			scroller.scrollTop = 0;
			return;
		}
		// First time it scrolls: open just before the first class. The anchor is kept only once
		// the classes are known (or the user scrolled), so a reload that sizes the grid before
		// the events arrive still opens at the first class; after that, adding a class keeps
		// the view where it is (the anchor wins)
		const minutes = anchorMinutes.current ?? initialScrollMinutes(firstClassMinutes);
		scroller.scrollTop = Math.max(0, minutesToGridPx(minutes, gridHeight) - DAY_HEADER_PX);
		if (anchorMinutes.current !== null || firstClassMinutes !== null) {
			anchorMinutes.current = minutes;
		}
	}, [scrollRef, gridHeight, scrollsInside, firstClassMinutes]);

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
		storage((store) => store.setItem(STORAGE_KEY, next), undefined);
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
