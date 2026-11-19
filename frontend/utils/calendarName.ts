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
	return { name, ok: true, error: null };
}
