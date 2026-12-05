import type { Course } from '@/types';

// The dashboard's search filters, applied in the browser to a requirement's course list (its
// "Search Courses" list never comes from a search). The same rules as the backend search
// (backend/hoagieplan/api/dashboard/search.py filter_conditions); Sort is applied after this
// by the dashboard, as for any search.

export interface RequirementCourseFilter {
	// Term code ("Offered in"), '' for any
	termFilter: string;
	// Area codes ("QCR"), any of them
	distributionFilters: string[];
	// First digit of the catalog number ("3" for 300-level), any of them
	levelFilter: string[];
	// "A-F", "P/D/F", "Audit", any of them
	gradingFilter: string[];
}

// Which grading bases allow each grading choice (backend GRADING_OPTIONS)
const GRADING_BASES: Record<string, string[]> = {
	'A-F': ['FUL', 'GRD', 'NAU', 'NPD'],
	'P/D/F': ['PDF', 'FUL', 'NAU'],
	Audit: ['FUL', 'PDF', 'ARC', 'NGR', 'NOT', 'NPD', 'YR'],
};

function offeredIn(course: Course, term: string): boolean {
	// The terms the course was offered in, when the list has them; else its own offering
	return course.terms?.length ? course.terms.includes(term) : course.guid.startsWith(term);
}

function hasArea(course: Course, areas: string[]): boolean {
	// "CD or EC" counts for either; areas match as whole words
	const short = (course.distribution_area_short ?? '').toUpperCase();
	return areas.some((area) => new RegExp(`(^|[^A-Z])${area.toUpperCase()}([^A-Z]|$)`).test(short));
}

function hasLevel(course: Course, levels: string[]): boolean {
	const number = String(course.catalog_number ?? '');
	return levels.some((level) => number.startsWith(level));
}

function allowsGrading(course: Course, options: string[]): boolean {
	const basis = (course.grading_basis ?? '').toUpperCase();
	return options.some((option) => (GRADING_BASES[option] ?? []).includes(basis));
}

/** The courses of a requirement's list that pass the dashboard filters (order kept). */
export function filterRequirementCourses(
	courses: readonly Course[],
	filter: RequirementCourseFilter
): Course[] {
	return courses.filter(
		(course) =>
			(!filter.termFilter || offeredIn(course, filter.termFilter)) &&
			(filter.distributionFilters.length === 0 || hasArea(course, filter.distributionFilters)) &&
			(filter.levelFilter.length === 0 || hasLevel(course, filter.levelFilter)) &&
			(filter.gradingFilter.length === 0 || allowsGrading(course, filter.gradingFilter))
	);
}
