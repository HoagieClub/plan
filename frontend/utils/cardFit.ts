/**
 * Fit-based card text: for each block, measure the room it has (height =
 * duration × px per hour at the current zoom; width = its lane's width) and choose the
 * richest text that fits with the current font. Order (from a real-render matrix):
 *   A   "COS 226 P01" / "10:40–12:00"
 *   A3  "COS 226" / "P01" / "10:40–12:00"            (the class wraps; the full range stays)
 *   AW  "COS 226" / "P01" / "10:40–" / "12:00"       (range wrapped: judgment call)
 *   NW  "COS" / "226" / "P01" / "10:40–" / "12:00"   (stacked class, range wrapped: judgment)
 *   B   "COS 226 P01" / "10:40"
 *   B3  "COS 226" / "P01" / "10:40"
 *   N4  "COS" / "226" / "P01" / "10:40"
 *   C   "COS 226 P01"
 *   D   "COS 226" / "P01"
 *   N3  "COS" / "226" / "P01"
 *   E   "COS 226"
 *   F   "COS" / "226"
 *   none: no text (a lane too narrow even for "COS"; the colour and the hover label carry it)
 * The full range comes before a start-only time whenever any wrapping fits it. The section
 * never shows without the class. No location (the hover label has it). Padding: 3px/6px,
 * or 1px top/bottom and/or 2px sides when that is what lets a variant fit.
 */

export type CardVariant =
	| 'A'
	| 'A3'
	| 'AW'
	| 'NW'
	| 'B'
	| 'B3'
	| 'N4'
	| 'C'
	| 'D'
	| 'N3'
	| 'E'
	| 'F'
	| 'none';
export type CardLine = { text: string; bold: boolean };
/** `tight`: 1px top/bottom padding; `narrow`: 2px side padding (each only when needed). */
export type CardText = { variant: CardVariant; lines: CardLine[]; tight: boolean; narrow: boolean };

/**
 * Card text metrics (Calendar.scss): the course line 11px bold and the time line 10px, both
 * on 11px lines.
 */
export const CARD_LINE_PX = 11;
export const CARD_PAD_X = 6;
export const CARD_PAD_X_NARROW = 2;
export const CARD_PAD_Y = 3;
export const CARD_PAD_Y_TIGHT = 1;
/** The time line's font size (the course line is 11px). */
export const CARD_TIME_FONT_PX = 10;

/** Width of a text in px; `bold` for the course line (700, 11px), regular for times (10px). */
export type MeasureText = (text: string, bold: boolean) => number;

/**
 * A per-character estimate (Poppins proportions), used where canvas measuring is not
 * available (tests, server render).
 */
export const estimateTextWidth: MeasureText = (text, bold) => {
	let width = 0;
	for (const char of text) {
		if (char === ' ') {
			width += 3.1;
		} else if (/[0-9]/.test(char)) {
			width += bold ? 7.0 : 6.0;
		} else if (/[:–-]/.test(char)) {
			width += bold ? 3.6 : 3.3;
		} else if (/[A-Z]/.test(char)) {
			width += bold ? 7.9 : 6.6;
		} else {
			width += bold ? 6.4 : 5.5;
		}
	}
	return width;
};

export type CardFitInput = {
	/** Block height and lane width in px (the whole block, padding included). */
	heightPx: number;
	widthPx: number;
	dept: string;
	number: string;
	section: string;
	/** Short times, "10:40" and "12:00". */
	start: string;
	end: string;
};

/** The candidates, richest first (see the order above). */
export function cardCandidates(input: CardFitInput): [CardVariant, CardLine[]][] {
	const { dept, number, section, start, end } = input;
	const code = `${dept} ${number}`;
	const full = `${code} ${section}`;
	const range = `${start}–${end}`;
	const b = (text: string): CardLine => ({ text, bold: true });
	const r = (text: string): CardLine => ({ text, bold: false });
	return [
		['A', [b(full), r(range)]],
		['A3', [b(code), b(section), r(range)]],
		['AW', [b(code), b(section), r(`${start}–`), r(end)]],
		['NW', [b(dept), b(number), b(section), r(`${start}–`), r(end)]],
		['B', [b(full), r(start)]],
		['B3', [b(code), b(section), r(start)]],
		['N4', [b(dept), b(number), b(section), r(start)]],
		['C', [b(full)]],
		['D', [b(code), b(section)]],
		['N3', [b(dept), b(number), b(section)]],
		['E', [b(code)]],
		['F', [b(dept), b(number)]],
	];
}

/** Candidates from this index on (C, D, N3, E, F) carry no time. */
const FIRST_WITHOUT_TIME = 7;

/** The richest card text that fits the block (see the order above). */
export function chooseCardText(
	input: CardFitInput,
	measure: MeasureText = estimateTextWidth
): CardText {
	const candidates = cardCandidates(input);
	const firstFit = (padX: number) => {
		for (let index = 0; index < candidates.length; index++) {
			const [variant, lines] = candidates[index];
			for (const padY of [CARD_PAD_Y, CARD_PAD_Y_TIGHT]) {
				const width = input.widthPx - 2 * padX;
				const tall = lines.length * CARD_LINE_PX + 2 * padY <= input.heightPx + 0.01;
				if (tall && lines.every((line) => measure(line.text, line.bold) <= width + 0.5)) {
					return { index, variant, lines, tight: padY === CARD_PAD_Y_TIGHT };
				}
			}
		}
		return null;
	};
	// Normal side padding first. The narrow 2px sides only when that gains a time line (or
	// any text at all): e.g. a 50-min block in two lanes keeps "COS 226 P01" / its range.
	const normal = firstFit(CARD_PAD_X);
	let chosen = normal ? { ...normal, narrow: false } : null;
	if (!normal || normal.index >= FIRST_WITHOUT_TIME) {
		const narrow = firstFit(CARD_PAD_X_NARROW);
		if (narrow && (!normal || narrow.index < normal.index)) {
			chosen = { ...narrow, narrow: true };
		}
	}
	if (!chosen) {
		// Too narrow for any text: the colour and the hover label carry the block
		return { variant: 'none', lines: [], tight: false, narrow: true };
	}
	return {
		variant: chosen.variant,
		lines: chosen.lines,
		tight: chosen.tight,
		narrow: chosen.narrow,
	};
}

/** In the browser: canvas text measuring with the card's font, cached per string. */
export function createCanvasMeasure(fontFamily: string): MeasureText {
	if (typeof document === 'undefined') {
		return estimateTextWidth;
	}
	const context = document.createElement('canvas').getContext('2d');
	if (!context) {
		return estimateTextWidth;
	}
	const cache = new Map<string, number>();
	return (text, bold) => {
		const key = `${bold ? 'b' : 'r'}|${text}`;
		let width = cache.get(key);
		if (width === undefined) {
			context.font = bold ? `700 11px ${fontFamily}` : `400 ${CARD_TIME_FONT_PX}px ${fontFamily}`;
			width = context.measureText(text).width;
			cache.set(key, width);
		}
		return width;
	};
}
