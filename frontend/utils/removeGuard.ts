/**
 * True for the second (or later) click of a double-click. The first click already acted, and
 * its row or card has collapsed by now, so this click would land on the one that moved under
 * the mouse. Enter and Space give a detail of 0 and always count.
 */
export function isFollowUpClick(detail: number): boolean {
	return detail > 1;
}
