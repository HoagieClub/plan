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
