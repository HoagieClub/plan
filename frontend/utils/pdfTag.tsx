// Darker versions of #fa9f3e and #ff6161
export const TAG_YES = '#b35e00';
export const TAG_NO = '#d5393f';

const pdfGradingOptions = ['PDF', 'FUL', 'NAU'];

export const getPdfTag = (gradingBasis: string): string => {
	return pdfGradingOptions.includes(gradingBasis) ? 'PDF' : 'NPDF';
};

export const getPdfColor = (pdfTag: string): string => {
	// AA (4.5:1) against white, as text and as a pill behind white text
	return pdfTag === 'PDF' ? TAG_YES : TAG_NO;
};
