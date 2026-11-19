/** Calendar names: at most 32 characters, trimmed, never empty. */
export const CALENDAR_NAME_MAX = 32;

export type CalendarNameCheck = { name: string; ok: boolean; error: string | null };

/** Length in characters as the server counts them (code points: an emoji is one). */
export function calendarNameLength(name: string): number {
	return [...name].length;
}

export function checkCalendarName(raw: string): CalendarNameCheck {
	const name = raw.trim();
	if (!name) {
		return { name, ok: false, error: 'Enter a name.' };
	}
	if (calendarNameLength(name) > CALENDAR_NAME_MAX) {
		return { name, ok: false, error: `At most ${CALENDAR_NAME_MAX} characters.` };
	}
	// "." and ".." would be path segments in the API URL
	if (name === '.' || name === '..') {
		return { name, ok: false, error: 'Use at least one letter or number.' };
	}
	return { name, ok: true, error: null };
}

/**
 * A duplicate's name: "<name> (copy)", or "(copy 2)", "(copy 3)"… so it doesn't collide with an
 * existing name, with the base cut so the whole stays within CALENDAR_NAME_MAX (stress #38).
 * A copy of a copy numbers on from the same base ("Plan (copy 3)" gives "Plan (copy 4)", not
 * "Plan (copy 3) (copy)", which a long name would cut to "…( (copy)").
 */
export function getUniqueCopyName(name: string, existingNames: readonly string[]): string {
	const base = name.replace(/ \(copy(?: \d{1,4})?\)$/, '').trimEnd() || name;
	const chars = [...base];
	const withSuffix = (suffix: string) =>
		`${chars
			.slice(0, CALENDAR_NAME_MAX - suffix.length)
			.join('')
			.trimEnd()}${suffix}`;
	let candidate = withSuffix(' (copy)');
	let n = 2;
	while (existingNames.includes(candidate)) {
		candidate = withSuffix(` (copy ${n})`);
		n += 1;
	}
	return candidate;
}
