// Distribution badge (and its Dist toggle) on search cards is hidden for now; set true to restore it. The backend distribution filter is unaffected.
export const SHOW_DISTRIBUTION_BADGE = false;

export const distributionAreas: { [key: string]: string } = {
	'Social Analysis': 'SA',
	'Science & Engineering - Lab': 'SEL',
	'Science & Engineering - No Lab': 'SEN',
	'Quant & Comp Reasoning': 'QCR',
	'Literature and the Arts': 'LA',
	'Historical Analysis': 'HA',
	'Ethical Thought & Moral Values': 'EM',
	'Epistemology & Cognition': 'EC',
	'Culture & Difference': 'CD',
	'': '',
};

export const distributionAreasInverse: { [key: string]: string } = {
	SA: 'Social Analysis',
	SEL: 'Science & Engineering - Lab',
	SEN: 'Science & Engineering - No Lab',
	QCR: 'Quant & Comp Reasoning',
	LA: 'Literature and the Arts',
	HA: 'Historical Analysis',
	EM: 'Ethical Thought & Moral Values',
	EC: 'Epistemology & Cognition',
	CD: 'Culture & Difference',
	'': '',
};

// "CD or EC" -> ["CD", "EC"] (also splits on "/" or ","); "" -> []
export function parseDistributionAreas(short: string | null | undefined): string[] {
	return (short ?? '')
		.split(/\s+or\s+|\s*[/,]\s*/i)
		.map((area) => area.trim())
		.filter(Boolean);
}

/** "Counts as CD or EC (choose one)" for a split area; "Distribution: QCR" otherwise. */
export function distributionLabel(areas: readonly string[]): string {
	if (areas.length > 1) {
		const list =
			areas.length === 2
				? areas.join(' or ')
				: `${areas.slice(0, -1).join(', ')} or ${areas[areas.length - 1]}`;
		return `Counts as ${list} (choose one)`;
	}
	return `Distribution: ${areas[0] ?? ''}`;
}
