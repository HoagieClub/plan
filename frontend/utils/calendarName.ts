/** Calendar names: at most 32 characters, trimmed, never empty. */
export const CALENDAR_NAME_MAX = 32;

export type CalendarNameCheck = { name: string; ok: boolean; error: string | null };

/** Length in characters as the server counts them (code points: an emoji is one). */
export function calendarNameLength(name: string): number {
	return [...name].length;
}

/**
 * The typed name cut to `max` characters as the server counts them (code points),
 * keeping whole characters as people see them: an emoji built from several code points (a
 * family, a flag) is kept whole or left out, never split. The field has no maxLength, which
 * counts UTF-16 units (two for most emoji).
 */
export function limitCalendarName(raw: string, max = CALENDAR_NAME_MAX): string {
	if (calendarNameLength(raw) <= max) {
		return raw;
	}
	const graphemes =
		typeof Intl !== 'undefined' && 'Segmenter' in Intl
			? Array.from(
					new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(raw),
					(part) => part.segment
				)
			: [...raw];
	let kept = '';
	let length = 0;
	for (const grapheme of graphemes) {
		length += calendarNameLength(grapheme);
		if (length > max) {
			break;
		}
		kept += grapheme;
	}
	return kept;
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
 * existing name, with the base cut so the whole stays within CALENDAR_NAME_MAX (stress #38),
 * by whole characters as people see them, so an emoji is never split.
 * A copy of a copy numbers on from the same base ("Plan (copy 3)" gives "Plan (copy 4)", not
 * "Plan (copy 3) (copy)", which a long name would cut to "…( (copy)").
 */
export function getUniqueCopyName(name: string, existingNames: readonly string[]): string {
	const base = name.replace(/ \(copy(?: \d{1,4})?\)$/, '').trimEnd() || name;
	const withSuffix = (suffix: string) =>
		`${limitCalendarName(base, CALENDAR_NAME_MAX - suffix.length).trimEnd()}${suffix}`;
	let candidate = withSuffix(' (copy)');
	let n = 2;
	while (existingNames.includes(candidate)) {
		candidate = withSuffix(` (copy ${n})`);
		n += 1;
	}
	return candidate;
}
