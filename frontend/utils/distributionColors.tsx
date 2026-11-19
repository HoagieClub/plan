// Each one is text on white (search cards) and a pill behind white text (course details), so
// each has at least 4.5:1 against white (WCAG AA). The earlier, lighter versions kept their hue
// and were darkened only as far as needed.
export const distributionColors: Record<string, string> = {
	SA: '#6c7a55', // was #d4e4bc
	SEL: '#647883', // was #96acb7
	SEN: '#36558f',
	QCR: '#287f87', // was #78cad2
	LA: '#48239c',
	HA: '#1c827e', // was #45a29e
	EM: '#ae610c', // was #f8a55f
	EC: '#c8495a', // was #f67280
	CD: '#9461aa', // was #af7ac5
	MULTI: '#697687', // For multiple distribution (was #a0aec0)
};

export const getDistributionColors = (distShort: string): string => {
	const isMultiDist = distShort.includes('OR');
	if (isMultiDist) {
		return distributionColors['MULTI'];
	}
	return distributionColors[distShort];
};
