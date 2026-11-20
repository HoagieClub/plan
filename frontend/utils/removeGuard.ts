// After a course's × is clicked, further clicks on that same × are ignored this long (a
// double-click, or a click while the remove is still going through). Other rows' × work at once.
export const REMOVE_GUARD_MS = 500;

export interface LastRemove {
	key: string;
	at: number;
}

/** True when a click on the × of `key` at `now` repeats the last remove of the same course. */
export function isRepeatRemove(last: LastRemove | null, key: string, now: number): boolean {
	return last !== null && last.key === key && now - last.at < REMOVE_GUARD_MS;
}

/**
 * True for the second (or later) click of a double-click. The first click already acted, and
 * its row or card has collapsed by now, so this click would land on the one that moved under
 * the mouse. Enter and Space give a detail of 0 and always count.
 */
export function isFollowUpClick(detail: number): boolean {
	return detail > 1;
}
