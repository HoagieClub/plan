// Time-of-day and day-of-week search filters for Course Planner search.
// Times are 24-hour "HH:MM" strings, which is what the backend's start/end params take.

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

export function describeDays(value: TimeDayFilterValue): string | null {
	if (value.days.length === 0) {
		return null;
	}
	return WEEKDAYS.filter((d) => value.days.includes(d.value))
		.map((d) => d.value)
		.join(' ');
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
		const ordered = WEEKDAYS.filter((d) => value.days.includes(d.value)).map((d) => d.value);
		query += `&days=${ordered.map(encodeURIComponent).join(',')}`;
	}
	if (options.noConflictWith) {
		query += `&no_conflict_with=${encodeURIComponent(options.noConflictWith)}`;
	}
	return query;
}
