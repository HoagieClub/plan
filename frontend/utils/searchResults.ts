import type { Course } from '@/types';
import { evaluateCourseFit, type Meeting } from '@/utils/calendarConflicts';

// Search results leave out courses already on the active calendar (by course id, else guid)
type CourseId = string | number | null | undefined;
type ResultCourse = { guid: string; course_id?: CourseId };
type CalendarEventCourse = { course: { guid: string; course_id?: CourseId } };

const idOf = (id: CourseId) => (id === null || id === undefined || id === '' ? null : String(id));

// `held`: guids of just-added courses whose card stays in place for a moment (ADDED_HOLD_MS)
export function withoutAddedCourses<T extends ResultCourse>(
	results: readonly T[],
	events: readonly CalendarEventCourse[],
	held: Readonly<Record<string, true>> = {}
): T[] {
	if (events.length === 0) {
		return [...results];
	}
	const addedGuids = new Set(events.map((event) => event.course.guid));
	const addedIds = new Set(events.map((event) => idOf(event.course.course_id)).filter(Boolean));
	return results.filter((course) => {
		if (held[course.guid]) {
			return true;
		}
		const id = idOf(course.course_id);
		return !addedGuids.has(course.guid) && !(id && addedIds.has(id));
	});
}

// The result count under the search box: "12 courses", or for a capped text-free search
// (the backend returns the first 500) "First 500 of 1,234". When every match is already on the
// calendar it says so ("Already added"), rather than "0 courses" (which reads as "not offered");
// kept short to fit beside the "Fits my week" chip
export function resultCountText(
	count: number,
	total?: number,
	truncated?: boolean,
	alreadyAdded = 0
): string {
	if (count === 0 && alreadyAdded > 0) {
		return alreadyAdded === 1 ? 'Already added' : `All ${alreadyAdded} added`;
	}
	if (truncated && total) {
		return `First ${count.toLocaleString('en-US')} of ${total.toLocaleString('en-US')}`;
	}
	return `${count} ${count === 1 ? 'course' : 'courses'}`;
}

// How many matches the count may call "already added". With "Fits my week" on it says
// "0 courses" when every result is hidden (owner, Q6-B): the calendar's own courses always fit
// around themselves, so the server returns them and only the client hides them.
export function alreadyAddedForCount(hiddenCount: number, fitsMyWeekOn: boolean): number {
	return fitsMyWeekOn ? 0 : hiddenCount;
}

// The total of a capped search ("First 499 of 1,071") without the courses already on the
// calendar: the server counts every match, including calendar courses past the first 500 that
// the client never sees, so take off all of the calendar's courses (each one fits around
// itself), or at least the ones left out of this page. Never below the count shown.
export function totalWithoutAdded(
	total: number | undefined,
	shownCount: number,
	hiddenCount: number,
	coursesOnCalendar: number
): number | undefined {
	if (!total) {
		return total;
	}
	return Math.max(shownCount, total - Math.max(hiddenCount, coursesOnCalendar));
}

// "Fits my week" right after a calendar change: results whose every section of some type now
// clashes with the committed classes (the backend's no_conflict_with rule) are left out at once,
// before the debounced search answers. Results without sections are kept (the server decides).
export function withoutClashingCourses<
	T extends Pick<Course, 'guid' | 'department_code' | 'catalog_number' | 'sections'>,
>(results: readonly T[], committed: Meeting[]): T[] {
	if (committed.length === 0) {
		return [...results];
	}
	return results.filter((course) => evaluateCourseFit(course, committed).status !== 'conflicts');
}

// A requirement's "Search Courses" chip: its count, and the same as words for its tooltip,
// accessible name and live announcement. When the server cut a group heading's list short
// (truncated), the count says there are more: "500+", or "37 of 500+" once filters hide some
// (owner: cap-500-plus)
export function requirementCountText(
	shown: number,
	listed: number,
	truncated = false
): { short: string; long: string } {
	const courses = (n: number) => (n === 1 ? '1 course' : `${n} courses`);
	if (!truncated) {
		return { short: String(shown), long: courses(shown) };
	}
	if (shown === listed) {
		return { short: `${listed}+`, long: `${listed} or more courses` };
	}
	return { short: `${shown} of ${listed}+`, long: `${shown} of ${listed} or more courses` };
}
