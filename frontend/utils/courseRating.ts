// Rating shown on search cards: the backend rating (own, or latest earlier same-title term), falling back to quality_of_course, plus an "F25" hint when it is from an earlier term.
import { abbreviateTerm, termsInverse } from './terms';

export type RatedCourse = {
	guid?: string | null;
	quality_of_course?: number | null;
	rating?: number | null;
	rating_term?: string | null;
};

type CourseRating = { value: number; termShort: string | null; termName: string | null };

const usable = (value: number | null | undefined): value is number =>
	typeof value === 'number' && Number.isFinite(value) && value > 0;

export function courseRating(course: RatedCourse): CourseRating | null {
	const value = usable(course.rating) ? course.rating : course.quality_of_course;
	if (!usable(value)) {
		return null;
	}
	const ownTerm = course.guid ? course.guid.slice(0, 4) : null;
	const term = usable(course.rating) ? (course.rating_term ?? null) : ownTerm;
	if (!term || !ownTerm || term === ownTerm) {
		return { value, termShort: null, termName: null };
	}
	const name = termsInverse[term];
	return { value, termName: name ?? term, termShort: name ? abbreviateTerm(name) : term };
}

export function ratingValue(course: RatedCourse): number | null {
	return courseRating(course)?.value ?? null;
}
