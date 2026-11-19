// Colors for the grading breakdown bar. Components are grouped into a few categories so the
// bar reads at a glance (warm = exams, blue = assignments, amber = papers, green = participation).
// Components in the same category get successive shades of the category's hue.
// Labels come from GRADING_FIELD_LABELS in backend/hoagieplan/api/dashboard/details.py.

export type GradingCategory = 'exams' | 'assignments' | 'papers' | 'participation' | 'other';

export const GRADING_CATEGORY_ORDER: readonly GradingCategory[] = [
	'exams',
	'assignments',
	'papers',
	'participation',
	'other',
];

export const GRADING_CATEGORY_LABELS: Record<GradingCategory, string> = {
	exams: 'Exams',
	assignments: 'Assignments',
	papers: 'Papers',
	participation: 'Participation',
	other: 'Other',
};

// Tailwind 600 / 400 / 800 / 300 shades of each hue, ordered for maximum contrast between
// neighbouring segments of the same category.
const CATEGORY_SHADES: Record<GradingCategory, readonly string[]> = {
	exams: ['#e11d48', '#fb7185', '#9f1239', '#fda4af'],
	assignments: ['#2563eb', '#60a5fa', '#1e40af', '#93c5fd'],
	papers: ['#d97706', '#fbbf24', '#92400e', '#fcd34d'],
	participation: ['#059669', '#34d399', '#065f46', '#6ee7b7'],
	other: ['#6b7280', '#9ca3af', '#374151', '#d1d5db'],
};

/** Color for the part of the bar that the listed components do not account for. */
export const UNSPECIFIED_GRADING_COLOR = '#e5e7eb';

export function getGradingCategory(label: string): GradingCategory {
	const key = label.trim().toLowerCase();
	// Papers first, so "Paper in lieu of final" is a paper, not an exam
	if (/\b(paper|essay)/.test(key)) {
		return 'papers';
	}
	if (/\b(exam|quiz|test)/.test(key)) {
		return 'exams';
	}
	if (/\b(assign|problem|lab|project|homework)/.test(key)) {
		return 'assignments';
	}
	if (/\b(particip|presentation|attendance|discussion)/.test(key)) {
		return 'participation';
	}
	return 'other';
}

/** Color for the `index`-th component (0-based) within a category. */
export function getGradingColor(category: GradingCategory, index: number): string {
	const shades = CATEGORY_SHADES[category];
	return shades[index % shades.length];
}
