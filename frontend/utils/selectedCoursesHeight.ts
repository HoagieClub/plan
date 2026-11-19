// Selected Courses list height (px) and how far its divider may go

// One row: a 46px bar plus 6px spacing (see SelectedCourses.module.css)
export const ROW_HEIGHT = 52;
export const LIST_PADDING = 4;
// The list always shows at least two rows, by default and after a drag (also a height saved
// earlier, which is clamped up), so it never hides almost every course
export const MIN_ROWS = 2;
export const LIST_MIN_PX = MIN_ROWS * ROW_HEIGHT + LIST_PADDING;

/** The list height that shows every row (two rows at least). */
export function allRowsHeight(courseCount: number): number {
	return Math.max(MIN_ROWS, courseCount) * ROW_HEIGHT + LIST_PADDING;
}

/**
 * How far down the divider goes: to the end of the course list, never past `room` (the space
 * to the calendar's bottom edge) and never below the two-row minimum.
 */
export function listMaxHeight(room: number, courseCount: number): number {
	return Math.max(LIST_MIN_PX, Math.floor(Math.min(room, allRowsHeight(courseCount))));
}

/** A dragged, typed or saved height, kept between the minimum and `max`. */
export function clampListHeight(height: number, max: number): number {
	return Math.round(Math.max(LIST_MIN_PX, Math.min(max, height)));
}
