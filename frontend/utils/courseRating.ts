// Rating shown on search cards: the backend rating (own, or latest earlier same-title term), falling back to quality_of_course.
// The term it comes from ("F25") is still worked out by ratingSourceTerm, but cards do not show it for now (SHOW_RATING_TERM).
import { abbreviateTerm, termsInverse } from './terms';

export type RatedCourse = {
	guid?: string | null;
	quality_of_course?: number | null;
	rating?: number | null;
	rating_term?: string | null;
};

type RatingTerm = { termShort: string; termName: string };
type CourseRating = { value: number; termShort: string | null; termName: string | null };

// Owner decision (hide-rating-label): show only the most recent rating, with no term hint.
// Set to true to bring the "F25" hint back on search and dashboard cards.
export const SHOW_RATING_TERM = false;

const usable = (value: number | null | undefined): value is number =>
	typeof value === 'number' && Number.isFinite(value) && value > 0;

// The earlier term a borrowed rating comes from, or null when it is the offering's own.
export function ratingSourceTerm(course: RatedCourse): RatingTerm | null {
	const value = usable(course.rating) ? course.rating : course.quality_of_course;
	if (!usable(value)) {
		return null;
	}
	const ownTerm = course.guid ? course.guid.slice(0, 4) : null;
	const term = usable(course.rating) ? (course.rating_term ?? null) : ownTerm;
	if (!term || !ownTerm || term === ownTerm) {
		return null;
	}
	const name = termsInverse[term];
	return { termName: name ?? term, termShort: name ? abbreviateTerm(name) : term };
}

export function courseRating(course: RatedCourse): CourseRating | null {
	const value = usable(course.rating) ? course.rating : course.quality_of_course;
	if (!usable(value)) {
		return null;
	}
	const source = SHOW_RATING_TERM ? ratingSourceTerm(course) : null;
	return { value, termShort: source?.termShort ?? null, termName: source?.termName ?? null };
}

export function ratingValue(course: RatedCourse): number | null {
	return courseRating(course)?.value ?? null;
}
