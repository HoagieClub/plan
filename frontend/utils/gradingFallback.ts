/** One grading component of a course, e.g. { label: "Final exam", percent: 30 }. */
export interface GradingItemLike {
	label?: unknown;
	percent?: unknown;
}

export interface GradingTermLike {
	term_code: string;
	grading?: readonly GradingItemLike[] | null;
}

/** True for a grading row that can be drawn: a non-empty label and a positive percent. */
export function isUsableGradingItem(item: GradingItemLike | null | undefined): boolean {
	return (
		!!item &&
		typeof item.label === 'string' &&
		item.label.trim() !== '' &&
		typeof item.percent === 'number' &&
		Number.isFinite(item.percent) &&
		item.percent > 0
	);
}

export function hasGradingData(term: GradingTermLike | null | undefined): boolean {
	return !!term?.grading?.some(isUsableGradingItem);
}

/**
 * Index of the term whose grading should be shown for the selected term: the selected term
 * itself when it has grading rows, otherwise the term closest to it in time that does (the
 * newer one on a tie). Returns -1 when no term has grading rows. The terms may be in any order.
 */
export function pickGradingTermIndex(
	terms: readonly GradingTermLike[],
	selectedIdx: number
): number {
	if (hasGradingData(terms[selectedIdx])) {
		return selectedIdx;
	}
	// Indices from newest to oldest; distance is counted in offerings, not in term-code units
	const newestFirst = terms
		.map((_, index) => index)
		.sort((a, b) => Number(terms[b].term_code) - Number(terms[a].term_code) || a - b);
	const position = newestFirst.indexOf(selectedIdx);
	if (position === -1) {
		return newestFirst.find((index) => hasGradingData(terms[index])) ?? -1;
	}
	for (let distance = 1; distance < newestFirst.length; distance++) {
		const newer = newestFirst[position - distance];
		if (newer !== undefined && hasGradingData(terms[newer])) {
			return newer;
		}
		const older = newestFirst[position + distance];
		if (older !== undefined && hasGradingData(terms[older])) {
			return older;
		}
	}
	return -1;
}
