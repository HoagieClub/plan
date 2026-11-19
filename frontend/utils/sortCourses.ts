import type { Course } from '@/types';

import { ratingValue, type RatedCourse } from './courseRating';

// 'courseNumber' is the search API's order (backend make_sort_key, department-aware)
export const SORT_ORDERS = ['courseNumber', 'rating'] as const;

export type SortOrder = (typeof SORT_ORDERS)[number];

export const DEFAULT_SORT_ORDER: SortOrder = 'courseNumber';

export const SORT_ORDER_LABELS: Record<SortOrder, string> = {
	courseNumber: 'Course number',
	rating: 'Rating (high to low)',
};

export function isSortOrder(value: unknown): value is SortOrder {
	return typeof value === 'string' && (SORT_ORDERS as readonly string[]).includes(value);
}

// A stored sort value: old values ('relevance', 'code') and anything unexpected become the default
export function normalizeStoredSortOrder(value: unknown): SortOrder {
	return isSortOrder(value) ? value : DEFAULT_SORT_ORDER;
}

// The search API sorts by rating itself (sort=rating, PLAN-53), before its result cap, so a
// capped search returns the top-rated courses. Course number is its default order.
export function sortQuery(order: SortOrder): string {
	return order === 'rating' ? '&sort=rating' : '';
}

// Cache key for a search's results: the same text sorted differently is a different result
export function searchCacheKey(query: string, order: SortOrder): string {
	return `${order}|${query}`;
}

const codeCollator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

type SortableCourse = Pick<Course, 'crosslistings'> & RatedCourse;

// True when some course has a usable rating (with the search rating fallback, see courseRating)
export function hasAnyRating(courses: readonly SortableCourse[]): boolean {
	return courses.some((course) => ratingValue(course) !== null);
}

// The order applied to a list: rating falls back to course number when nothing is rated
export function effectiveSortOrder(order: SortOrder, hasRatings: boolean): SortOrder {
	return order === 'rating' && !hasRatings ? DEFAULT_SORT_ORDER : order;
}

function compareCode(a: SortableCourse, b: SortableCourse): number {
	return codeCollator.compare(a.crosslistings ?? '', b.crosslistings ?? '');
}

// A sorted copy: courseNumber keeps the server order; rating is high to low, unrated last, ties by
// code. The dashboard sorts every list with it (search results and a requirement's course list,
// which never comes from the search API); the Course Planner asks the server (sortQuery), whose
// 500-result cap must apply after the sort.
export function sortCourses<T extends SortableCourse>(
	courses: readonly T[],
	order: SortOrder
): T[] {
	if (order === 'rating') {
		return courses.slice().sort((a, b) => {
			const ra = ratingValue(a);
			const rb = ratingValue(b);
			if (ra === null && rb === null) {
				return compareCode(a, b);
			}
			if (ra === null) {
				return 1;
			}
			if (rb === null) {
				return -1;
			}
			return rb - ra || compareCode(a, b);
		});
	}
	return courses.slice();
}
