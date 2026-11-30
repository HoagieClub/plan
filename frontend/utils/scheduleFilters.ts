// Time-of-day and day-of-week search filters for Course Planner search.
// Times are 24-hour "HH:MM" strings, which is what the backend's start/end params take.

import {
	GRID_END_HOUR,
	GRID_START_HOUR,
	formatMinutes12h,
	timeToMinutes,
} from './calendarConflicts';

export type Weekday = 'M' | 'T' | 'W' | 'Th' | 'F';

export interface TimeDayFilterValue {
	// Earliest allowed start, e.g. '10:00'. null means no lower bound.
	startTime: string | null;
	// Latest allowed end, e.g. '17:00'. null means no upper bound.
	endTime: string | null;
	// Allowed meeting days. Empty means any day.
	days: Weekday[];
}

export const EMPTY_TIME_DAY_FILTER: TimeDayFilterValue = {
	startTime: null,
	endTime: null,
	days: [],
};

export const WEEKDAYS: { value: Weekday; label: string }[] = [
	{ value: 'M', label: 'Monday' },
	{ value: 'T', label: 'Tuesday' },
	{ value: 'W', label: 'Wednesday' },
	{ value: 'Th', label: 'Thursday' },
	{ value: 'F', label: 'Friday' },
];

interface TimePreset {
	id: string;
	label: string;
	startTime: string | null;
	endTime: string | null;
}

export const TIME_PRESETS: TimePreset[] = [
	{ id: 'any', label: 'Any time', startTime: null, endTime: null },
	{ id: 'after-10', label: 'After 10am', startTime: '10:00', endTime: null },
	{ id: 'after-noon', label: 'After noon', startTime: '12:00', endTime: null },
	{ id: 'before-5', label: 'No classes after 5pm', startTime: null, endTime: '17:00' },
	{ id: 'daytime', label: '10am to 5pm', startTime: '10:00', endTime: '17:00' },
];

export function matchingPresetId(value: TimeDayFilterValue): string | null {
	const preset = TIME_PRESETS.find(
		(p) => p.startTime === value.startTime && p.endTime === value.endTime
	);
	return preset ? preset.id : null;
}

export function isTimeDayFilterActive(value: TimeDayFilterValue): boolean {
	return value.startTime !== null || value.endTime !== null || value.days.length > 0;
}

// "HH:MM" -> "10am" / "4:30pm"
function formatTime(time: string): string {
	const [h, m] = time.split(':').map(Number);
	if (Number.isNaN(h) || Number.isNaN(m)) {
		return time;
	}
	const period = h >= 12 ? 'pm' : 'am';
	const hour = h % 12 === 0 ? 12 : h % 12;
	return m === 0 ? `${hour}${period}` : `${hour}:${String(m).padStart(2, '0')}${period}`;
}

export function describeTimeRange(value: TimeDayFilterValue): string | null {
	const { startTime, endTime } = value;
	// A preset's range reads as the preset's own words ("After noon", not "After 12pm")
	const preset = TIME_PRESETS.find((p) => p.startTime === startTime && p.endTime === endTime);
	if (preset && preset.id !== 'any') {
		return preset.label;
	}
	if (startTime && endTime) {
		return `${formatTime(startTime)} to ${formatTime(endTime)}`;
	}
	if (startTime) {
		return `After ${formatTime(startTime)}`;
	}
	if (endTime) {
		return `Done by ${formatTime(endTime)}`;
	}
	return null;
}

// ---------------------------------------------------------------------------
// Custom range slider (PLAN-10): 8 AM to 11 PM in minutes since midnight
// ---------------------------------------------------------------------------

export const SLIDER_MIN = GRID_START_HOUR * 60;
export const SLIDER_MAX = GRID_END_HOUR * 60;
// 10-minute steps: classes start on :00/:30 and end on :20/:50
export const SLIDER_STEP = 10;
// PageUp / PageDown (and Shift + arrow) move an hour
export const SLIDER_PAGE_STEP = 60;
// Labelled ticks every 3 hours, as in the Figma
export const SLIDER_MARKS = [8, 11, 14, 17, 20, 23].map((hour) => ({
	value: hour * 60,
	label: formatMinutes12h(hour * 60),
}));

// Minutes since midnight -> "HH:MM"
export function minutesToTime(minutes: number): string {
	return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

const clamp = (minutes: number) => Math.min(SLIDER_MAX, Math.max(SLIDER_MIN, minutes));

// The slider's two thumbs for a filter: a missing bound sits at the end of the scale
export function sliderRange(value: TimeDayFilterValue): [number, number] {
	const start = timeToMinutes(value.startTime);
	const end = timeToMinutes(value.endTime);
	return [clamp(start ?? SLIDER_MIN), clamp(end ?? SLIDER_MAX)];
}

/**
 * The slider's two handles at least one step apart (a zero-length window is never offered).
 * The handle being moved pushes the other one along (MUI's "minimum distance" pattern), so a
 * handle one step from the other can still be dragged toward it; at an end of the scale both
 * stop.
 */
export function keepSliderGap(
	[start, end]: readonly number[],
	movedThumb: number
): [number, number] {
	if (end - start >= SLIDER_STEP) {
		return [start, end];
	}
	let [a, b] = movedThumb === 0 ? [start, start + SLIDER_STEP] : [end - SLIDER_STEP, end];
	if (a < SLIDER_MIN) {
		[a, b] = [SLIDER_MIN, SLIDER_MIN + SLIDER_STEP];
	} else if (b > SLIDER_MAX) {
		[a, b] = [SLIDER_MAX - SLIDER_STEP, SLIDER_MAX];
	}
	return [a, b];
}

// The filter's times for slider thumbs: a thumb at the end of the scale means no bound
export function rangeToTimes([start, end]: readonly number[]): Pick<
	TimeDayFilterValue,
	'startTime' | 'endTime'
> {
	return {
		startTime: start <= SLIDER_MIN ? null : minutesToTime(start),
		endTime: end >= SLIDER_MAX ? null : minutesToTime(end),
	};
}

// The chosen days in week order (M T W Th F)
const orderedDays = (value: TimeDayFilterValue) =>
	WEEKDAYS.filter((d) => value.days.includes(d.value)).map((d) => d.value);

export function describeDays(value: TimeDayFilterValue): string | null {
	if (value.days.length === 0) {
		return null;
	}
	return orderedDays(value).join(' ');
}

// A start that is not before the end makes an empty window; the backend rejects it too.
export function timeRangeError(value: TimeDayFilterValue): string | null {
	if (value.startTime && value.endTime && value.startTime >= value.endTime) {
		return 'The start time must be before the end time.';
	}
	return null;
}

// Query-string fragment ("&start=10:00&days=M,W") for the backend /search endpoint.
export function scheduleFilterQuery(
	value: TimeDayFilterValue,
	options: { noConflictWith?: string | null } = {}
): string {
	let query = '';
	if (!timeRangeError(value)) {
		if (value.startTime) {
			query += `&start=${encodeURIComponent(value.startTime)}`;
		}
		if (value.endTime) {
			query += `&end=${encodeURIComponent(value.endTime)}`;
		}
	}
	if (value.days.length > 0) {
		query += `&days=${orderedDays(value).map(encodeURIComponent).join(',')}`;
	}
	if (options.noConflictWith) {
		query += `&no_conflict_with=${encodeURIComponent(options.noConflictWith)}`;
	}
	return query;
}
