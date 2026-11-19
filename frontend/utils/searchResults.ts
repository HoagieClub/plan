// Search results leave out courses already on the active calendar (by course id, else guid)
type CourseId = string | number | null | undefined;
type ResultCourse = { guid: string; course_id?: CourseId };
type CalendarEventCourse = { course: { guid: string; course_id?: CourseId } };

const idOf = (id: CourseId) => (id === null || id === undefined || id === '' ? null : String(id));

export function withoutAddedCourses<T extends ResultCourse>(
	results: readonly T[],
	events: readonly CalendarEventCourse[]
): T[] {
	if (events.length === 0) {
		return [...results];
	}
	const addedGuids = new Set(events.map((event) => event.course.guid));
	const addedIds = new Set(events.map((event) => idOf(event.course.course_id)).filter(Boolean));
	return results.filter((course) => {
		const id = idOf(course.course_id);
		return !addedGuids.has(course.guid) && !(id && addedIds.has(id));
	});
}

// The result count under the search box: "12 courses", or for a capped text-free search
// (the backend returns the first 500) "First 500 of 1,234". When every match is already on the
// calendar it says so, rather than "0 courses" (which reads as "not offered")
export function resultCountText(
	count: number,
	total?: number,
	truncated?: boolean,
	alreadyAdded = 0
): string {
	if (count === 0 && alreadyAdded > 0) {
		return alreadyAdded === 1
			? 'Already on this calendar'
			: `All ${alreadyAdded} already on this calendar`;
	}
	if (truncated && total) {
		return `First ${count.toLocaleString('en-US')} of ${total.toLocaleString('en-US')}`;
	}
	return `${count} ${count === 1 ? 'course' : 'courses'}`;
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

// "Fits my week": the results in their sorted order, split into the ones that fit the week and
// the ones that clash. Courses with no times to check (TBA) go last among the fitting ones.
export function groupByFit<T>(
	items: readonly T[],
	statusOf: (item: T) => 'unknown' | 'tba' | 'fits' | 'partial' | 'conflicts'
): { fitting: T[]; clashing: T[] } {
	const fits: T[] = [];
	const unchecked: T[] = [];
	const clashing: T[] = [];
	for (const item of items) {
		const status = statusOf(item);
		if (status === 'conflicts') {
			clashing.push(item);
		} else if (status === 'tba' || status === 'unknown') {
			unchecked.push(item);
		} else {
			fits.push(item);
		}
	}
	return { fitting: [...fits, ...unchecked], clashing };
}

// "COS 226, ORF 245": the codes of the matches left out because they are already on the
// calendar, once each, in result order
export function addedCourseCodes(
	results: readonly { guid: string; department_code: string; catalog_number: string | number }[],
	shown: readonly { guid: string }[]
): string[] {
	const shownGuids = new Set(shown.map((course) => course.guid));
	const codes = results
		.filter((course) => !shownGuids.has(course.guid))
		.map((course) => `${course.department_code} ${course.catalog_number}`);
	return Array.from(new Set(codes));
}
