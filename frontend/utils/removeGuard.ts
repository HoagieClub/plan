// A follow-up click is ignored only this soon after the click that acted. The browser's click
// count follows the OS double-click speed, which can be set to several seconds (stress4 rank-19)
export const FOLLOW_UP_MS = 500;
// When the last click that acted came (event.timeStamp), across all guarded controls
let lastActingClickAt = Number.NEGATIVE_INFINITY;

/**
 * True for the second (or later) click of a double-click, right after the click that acted.
 * That click's row or card has collapsed by now, so this click would land on the one that
 * moved under the mouse. Enter and Space give a detail of 0 and always count. A click that
 * acts is remembered, so call this once per click, before acting.
 */
export function isFollowUpClick(detail: number, timeStamp: number): boolean {
	if (detail > 1 && timeStamp - lastActingClickAt < FOLLOW_UP_MS) {
		return true;
	}
	if (detail > 0) {
		lastActingClickAt = timeStamp;
	}
	return false;
}
