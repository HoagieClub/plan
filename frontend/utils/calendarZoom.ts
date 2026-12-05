// Height math for the calendar zoom (app/calendar/CalendarZoom.tsx).
import { GRID_END_HOUR, GRID_MINUTES_PER_ROW, GRID_START_HOUR } from './calendarConflicts';

export type CalendarZoom = 'fit' | 'comfortable';

/** Hours on the grid: 8 AM to 11 PM. */
export const HOURS_SHOWN = GRID_END_HOUR - GRID_START_HOUR;
/** First hour on the grid, in minutes since midnight. */
export const GRID_START_MINUTES = GRID_START_HOUR * 60;
/** The day header row above the hours (CalendarGrid): 13px day names in a 22px row. */
export const DAY_HEADER_PX = 22;
/** Fit day on short windows: this tall per hour, scrolling inside. */
export const COMFORTABLE_HOUR_PX = 44;
/**
 * Fit day keeps fitting the whole day while hours are at least this tall. 22px: every window
 * outside the phone/short layout (500px tall and up: hours of 23.8px or more) fits, and the
 * card text ladder still never cuts (50-minute classes drop to one line, "COS 226 L01").
 */
export const MIN_FIT_HOUR_PX = 22;
/** The phone/short layout (SHORT_LAYOUT_QUERY) keeps the earlier rule: fit only from 26px. */
export const SHORT_LAYOUT_MIN_FIT_HOUR_PX = 26;
/** The phone/short layout of Calendar.css (grid first, sidebar below, the page scrolls). */
export const SHORT_LAYOUT_QUERY = '(max-width: 719.98px), (max-height: 499.98px)';
/**
 * Hysteresis: once scrolling, Fit day only fits again with this much more room. Only the
 * phone/short layout can still reach the edge (elsewhere every window fits).
 */
export const FIT_HYSTERESIS_PX = 16;
/** Zoomed hours are at least this tall, and ZOOMED_STEP times Full day's at the same box. */
export const ZOOMED_MIN_HOUR_PX = 56;
export const ZOOMED_STEP = 1.5;
/** The calendar box never goes below this, even on a tiny window. */
export const MIN_BOX_PX = 160;

const gridHeightFor = (hourPx: number) => HOURS_SHOWN * hourPx + DAY_HEADER_PX;
/** The box height at which Fit day hours are exactly MIN_FIT_HOUR_PX. */
export const FIT_THRESHOLD_PX = gridHeightFor(MIN_FIT_HOUR_PX);
/** The same in the phone/short layout (SHORT_LAYOUT_MIN_FIT_HOUR_PX). */
export const SHORT_LAYOUT_FIT_THRESHOLD_PX = gridHeightFor(SHORT_LAYOUT_MIN_FIT_HOUR_PX);

/**
 * Heights for `available` px (from the top of the calendar box to the bottom of the
 * window). The box always fits the window.
 * - Fit day: the grid is the box (hour = (box - header) / 15) while hours are at least
 *   22px (26px in the phone/short layout, `shortLayout`); below that the grid switches to
 *   44px hours and scrolls inside. Coming back needs 16px more room than going
 *   (`wasScrolling`), so it doesn't flicker at the edge.
 * - Comfortable ("Zoomed"): always a visible step up from Full day at the same box: hours of
 *   max(56px, 1.5 x Full day's), scrolling inside.
 */
export function zoomHeights(
	available: number,
	zoom: CalendarZoom,
	wasScrolling = false,
	shortLayout = false
) {
	const box = Math.max(MIN_BOX_PX, Math.floor(available));
	if (zoom === 'comfortable') {
		// Full day's hour at this box (as drawn on a fresh layout, without the hysteresis)
		const fullDay = fullDayGrid(box, false, shortLayout);
		const hour = Math.max(ZOOMED_MIN_HOUR_PX, ZOOMED_STEP * hourOf(fullDay));
		const grid = gridHeightFor(hour);
		return { box, grid, scrollsInside: grid > box };
	}
	const grid = fullDayGrid(box, wasScrolling, shortLayout);
	return { box, grid, scrollsInside: grid > box };
}

const hourOf = (grid: number) => (grid - DAY_HEADER_PX) / HOURS_SHOWN;

/** Full day's grid height in a box: the box itself, or 44px hours when it is too short. */
function fullDayGrid(box: number, wasScrolling: boolean, shortLayout: boolean): number {
	const fitsFrom = shortLayout ? SHORT_LAYOUT_FIT_THRESHOLD_PX : FIT_THRESHOLD_PX;
	const threshold = wasScrolling ? fitsFrom + FIT_HYSTERESIS_PX : fitsFrom;
	return box < threshold ? Math.max(box, gridHeightFor(COMFORTABLE_HOUR_PX)) : box;
}

// Height of one grid row (GRID_MINUTES_PER_ROW minutes) in a grid of `gridPx`
const rowPx = (gridPx: number) =>
	(gridPx - DAY_HEADER_PX) / ((HOURS_SHOWN * 60) / GRID_MINUTES_PER_ROW);

/** Pixel offset inside a grid of `gridPx` where `minutes` (since midnight) starts. */
export function minutesToGridPx(minutes: number, gridPx: number): number {
	return DAY_HEADER_PX + ((minutes - GRID_START_MINUTES) / GRID_MINUTES_PER_ROW) * rowPx(gridPx);
}

/** The time (minutes since midnight) at pixel offset `px` inside a grid of `gridPx`. */
export function gridPxToMinutes(px: number, gridPx: number): number {
	return GRID_START_MINUTES + ((px - DAY_HEADER_PX) / rowPx(gridPx)) * GRID_MINUTES_PER_ROW;
}

/**
 * Where an inner-scrolling grid should open: 30 minutes before the first class, or at the
 * start of the day when there are none (the header stays pinned above).
 */
export function initialScrollMinutes(firstClassMinutes: number | null): number {
	if (firstClassMinutes === null) {
		return GRID_START_MINUTES;
	}
	return Math.max(GRID_START_MINUTES, firstClassMinutes - 30);
}
