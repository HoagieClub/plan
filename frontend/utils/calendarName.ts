/** Calendar names: at most 32 characters, trimmed, never empty. */
export const CALENDAR_NAME_MAX = 32;

export type CalendarNameCheck = { name: string; ok: boolean; error: string | null };

export function checkCalendarName(raw: string): CalendarNameCheck {
	const name = raw.trim();
	if (!name) {
		return { name, ok: false, error: 'Enter a name.' };
	}
	if (name.length > CALENDAR_NAME_MAX) {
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
 */
export function getUniqueCopyName(name: string, existingNames: readonly string[]): string {
	const withSuffix = (suffix: string) =>
		`${name.slice(0, CALENDAR_NAME_MAX - suffix.length).trimEnd()}${suffix}`;
	let candidate = withSuffix(' (copy)');
	let n = 2;
	while (existingNames.includes(candidate)) {
		candidate = withSuffix(` (copy ${n})`);
		n += 1;
	}
	return candidate;
}
