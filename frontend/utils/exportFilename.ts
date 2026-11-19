const MAX_CALENDAR_NAME_LENGTH = 50;

/**
 * Makes a calendar name safe to use inside a file name. Letters and digits of any
 * script, hyphens and underscores are kept; accents are dropped ("é" becomes "e");
 * everything else becomes an underscore. The result is trimmed and capped in length.
 * Returns '' when nothing usable is left.
 */
export function sanitizeCalendarName(name: string | null | undefined): string {
	const cleaned = (name ?? '')
		.normalize('NFKD')
		.replace(/\p{M}+/gu, '')
		.replace(/[^\p{L}\p{N}_-]+/gu, '_')
		.replace(/_+/g, '_');
	// Cut by character, not UTF-16 unit, so a character outside the basic plane is never split
	return [...cleaned]
		.slice(0, MAX_CALENDAR_NAME_LENGTH)
		.join('')
		.replace(/^[_-]+|[_-]+$/g, '');
}

/**
 * File name for an exported calendar, e.g. "Fall 2026_Backup_plan_schedule.ics".
 * The calendar name is included so exports of two calendars in one term do not
 * share a name; it is left out when the calendar has no usable name.
 */
export function calendarExportFilename(
	term: string,
	calendarName: string | null | undefined
): string {
	const safeName = sanitizeCalendarName(calendarName);
	return safeName ? `${term}_${safeName}_schedule.ics` : `${term}_schedule.ics`;
}
