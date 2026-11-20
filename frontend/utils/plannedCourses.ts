/** Courses the user has planned, keyed by semester number (1 = first fall, 8 = last spring). */
export type PlannedCourses<T> = Record<string, T[]>;

interface ResponseLike {
	ok: boolean;
	json(): Promise<unknown>;
}

interface CourseIdParts {
	course_id: number | string;
	crosslistings: string;
}

/** True when the body looks like planned courses: an object whose values are all lists. */
export function isPlannedCourses(data: unknown): data is PlannedCourses<unknown> {
	return (
		typeof data === 'object' &&
		data !== null &&
		!Array.isArray(data) &&
		Object.values(data).every(Array.isArray)
	);
}

/**
 * Reads the planned-courses response. Returns null when the request failed (for example a
 * 401 after the session expired), the body is not JSON, or the body is an error message
 * rather than courses, so callers never try to read courses out of an error body.
 */
export async function readPlannedCourses<T>(
	response: ResponseLike
): Promise<PlannedCourses<T> | null> {
	if (!response.ok) {
		return null;
	}
	try {
		const data = await response.json();
		return isPlannedCourses(data) ? (data as PlannedCourses<T>) : null;
	} catch {
		return null;
	}
}

// Dashboard id of a course: `${course_id}|${crosslistings}`
export const dashboardId = (course: CourseIdParts) => `${course.course_id}|${course.crosslistings}`;

/** Unique dashboard ids (`course_id|crosslistings`) for one semester; empty if it is missing. */
export function semesterCourseIds(
	userCourses: PlannedCourses<CourseIdParts> | null | undefined,
	semester: number
): string[] {
	const courses = userCourses?.[semester] ?? [];
	return [...new Set(courses.map(dashboardId))];
}

/** Dashboard ids of the search results that are not already in a semester, in search order. */
export function searchIdsNotPlanned(
	plannedIds: Iterable<string>,
	searchResults: readonly CourseIdParts[]
): string[] {
	const planned = new Set(plannedIds);
	return searchResults.map(dashboardId).filter((id) => !planned.has(id));
}

/**
 * Whether a course whose save failed is still where that move put it, so putting it back is
 * right: in the target semester (`to`), or out of its old semester when it was taken back to
 * the search results. False once it was moved again, or is already back in `from`.
 */
export function failedMoveStillInPlace(
	items: Readonly<Record<string, readonly (string | number)[]>>,
	id: string,
	from: string,
	to: string,
	searchId: string
): boolean {
	const toSemester = to !== searchId;
	const moved = toSemester ? (items[to] ?? []).includes(id) : !(items[from] ?? []).includes(id);
	return moved && !(toSemester && from !== searchId && (items[from] ?? []).includes(id));
}
