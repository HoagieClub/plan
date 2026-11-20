// Fit-based card text: from the room a block has (duration x px per hour, lane width), the
// richest variant that fits with the current font. What a card says, in order of importance:
// the class (department and number, "ECO 539B"), then its full time, then the section. So the
// candidates go: the full range with the section (A "COS 226 P01"/"10:40–12:00", A3, AW, NW:
// the section always on the last line), the full range without it (A2, AW2, NW2), the start
// time with and without the section (B, B3, N4, B2, NB), no time (C, D, N3, E "COS 226", F
// "COS"/"226"). AW/NW wrap the range, N*/F stack the department over the number.
// Lanes too narrow for any time across: rotated text (top to bottom, the first line on the
// right, so it reads like the card turned a quarter turn), using the block's height: VR the
// class and its range as two columns, VS the class and the start time (only when the range is
// too long for the height), when the lane is wide enough for two columns at their normal sizes
// (11px class, 10px time); else VC the class alone, V2 the department and the number as two
// columns, V1 the department alone. Upright text that shows a time is kept over rotated text;
// upright text without a time gives way to VR (the whole time) only; VS only when no upright
// text fits at all.
// Text stays 11px whenever it fits; only when V1 is too long at 11px does it step down 1px at
// a time (10, 9, 8px: `fontPx`) to the largest size that fits. Below 8px, I: the department's
// initial at 8px. Never blank, never cut. The section never shows without the class.
// Padding 3px/6px (rotated: 3px/1px), tighter only when it helps.

export type CardVariant =
	| 'A'
	| 'A3'
	| 'AW'
	| 'NW'
	| 'A2'
	| 'AW2'
	| 'NW2'
	| 'B'
	| 'B3'
	| 'N4'
	| 'B2'
	| 'NB'
	| 'C'
	| 'D'
	| 'N3'
	| 'E'
	| 'F'
	| 'VR'
	| 'VS'
	| 'VC'
	| 'V2'
	| 'V1'
	| 'I';
export type CardLine = { text: string; bold: boolean };
/**
 * `tight`: 1px top/bottom padding; `narrow`: 2px side padding (each only when needed);
 * `vertical`: each line is a column of top-to-bottom text; `fontPx`: V1 or I below 11px (10 to
 * 8); `overflows`: I taller than the block (a block under 10px tall; the letter is still drawn).
 */
export type CardText = {
	variant: CardVariant;
	lines: CardLine[];
	tight: boolean;
	narrow: boolean;
	vertical?: boolean;
	fontPx?: number;
	overflows?: boolean;
};

/** The smallest text size (V1 stepped down, and the initial), when 11px is too long for the block. */
export const CARD_MIN_FONT_PX = 8;

/**
 * Card text metrics (Calendar.scss): the course line 11px bold and the time line 10px, both
 * on 11px lines.
 */
export const CARD_LINE_PX = 11;
export const CARD_PAD_X = 6;
export const CARD_PAD_X_NARROW = 2;
export const CARD_PAD_Y = 3;
export const CARD_PAD_Y_TIGHT = 1;
/**
 * Rotated text's side padding: the glyphs sit inside their line boxes (about 1.5px of room on
 * each side), so 1px keeps them clear of the edge while two columns fit a 24px lane.
 */
export const CARD_PAD_X_VERTICAL = 1;
/**
 * With the tight padding, the lines may be up to this much taller than the block: the glyphs
 * (10-11px text) sit inside their 11px line boxes, so two lines still read in a 23px block.
 * This is what keeps "COS 226 P01" / "10:40–11:30" on 50-minute blocks in Full day on short
 * windows (1280x569: about 23.5px per 50 minutes).
 */
export const CARD_TIGHT_SLACK_PX = 1;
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
	/** The card's line height in px: CARD_LINE_PX, unless the user overrides text spacing. */
	linePx?: number;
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
		// The full range, with the section (always last)
		['A', [b(full), r(range)]],
		['A3', [b(code), r(range), b(section)]],
		['AW', [b(code), r(`${start}–`), r(end), b(section)]],
		['NW', [b(dept), b(number), r(`${start}–`), r(end), b(section)]],
		// The full range without the section
		['A2', [b(code), r(range)]],
		['AW2', [b(code), r(`${start}–`), r(end)]],
		['NW2', [b(dept), b(number), r(`${start}–`), r(end)]],
		// The start time, with and without the section
		['B', [b(full), r(start)]],
		['B3', [b(code), r(start), b(section)]],
		['N4', [b(dept), b(number), r(start), b(section)]],
		['B2', [b(code), r(start)]],
		['NB', [b(dept), b(number), r(start)]],
		// No time
		['C', [b(full)]],
		['D', [b(code), b(section)]],
		['N3', [b(dept), b(number), b(section)]],
		['E', [b(code)]],
		['F', [b(dept), b(number)]],
	];
}

/** A time line is the only regular (not bold) line. */
const hasTime = (lines: CardLine[]) => lines.some((line) => !line.bold);
/** 0 no time, 1 the start time, 2 the full range (on one line or wrapped). */
const timeLevel = (lines: CardLine[]) => {
	if (lines.some((line) => !line.bold && line.text.includes('–'))) {
		return 2;
	}
	return hasTime(lines) ? 1 : 0;
};

/** The richest card text that fits the block (see the order above). */
export function chooseCardText(
	input: CardFitInput,
	measure: MeasureText = estimateTextWidth
): CardText {
	const candidates = cardCandidates(input);
	const linePx = input.linePx ?? CARD_LINE_PX;
	const firstFit = (padX: number) => {
		for (let index = 0; index < candidates.length; index++) {
			const [variant, lines] = candidates[index];
			for (const padY of [CARD_PAD_Y, CARD_PAD_Y_TIGHT]) {
				const width = input.widthPx - 2 * padX;
				const slack = padY === CARD_PAD_Y_TIGHT ? CARD_TIGHT_SLACK_PX : 0;
				const tall = lines.length * linePx + 2 * padY <= input.heightPx + slack + 0.01;
				if (tall && lines.every((line) => measure(line.text, line.bold) <= width)) {
					return { index, variant, lines, tight: padY === CARD_PAD_Y_TIGHT };
				}
			}
		}
		return null;
	};
	// Normal side padding first. The narrow 2px sides only when that gains time (a time line
	// where there was none, or the full range where there was only the start), or any text at
	// all: e.g. a 50-min block in two lanes keeps "COS 226 P01" / its range.
	const normal = firstFit(CARD_PAD_X);
	let chosen = normal ? { ...normal, narrow: false } : null;
	if (!normal || timeLevel(normal.lines) < 2) {
		const narrow = firstFit(CARD_PAD_X_NARROW);
		const gains =
			narrow &&
			(!normal ||
				(timeLevel(normal.lines) === 0
					? narrow.index < normal.index
					: timeLevel(narrow.lines) > timeLevel(normal.lines)));
		if (narrow && gains) {
			chosen = { ...narrow, narrow: true };
		}
	}
	// Upright text without a time: rotated text when it can add the whole time (VR). The start
	// time alone (VS) is not worth turning readable upright text on its side: only when no
	// upright text fits at all.
	if (!chosen || !hasTime(chosen.lines)) {
		const rotated = chooseRotatedText(input, measure, chosen ? 'range' : 'time');
		if (rotated) {
			return rotated;
		}
	}
	if (!chosen) {
		return chooseVerticalText(input, measure);
	}
	return {
		variant: chosen.variant,
		lines: chosen.lines,
		tight: chosen.tight,
		narrow: chosen.narrow,
	};
}

/**
 * Rotated text (top to bottom, the first line in the rightmost column). Each column is as
 * thick as its line: the class line 11px (`linePx`), the time line 10px (10/11 of it), plus
 * 1px at each side; each line, plus the top and bottom padding, must fit along the height.
 * `want`: 'range' VR (class / range) only; 'time' VR, else VS (class / start time); 'class'
 * VC (the class), V2 (department / number), V1 (department). Nothing here is smaller than its
 * normal size.
 */
function chooseRotatedText(
	input: CardFitInput,
	measure: MeasureText,
	want: 'range' | 'time' | 'class'
): CardText | null {
	const { dept, number, start, end } = input;
	const code = `${dept} ${number}`;
	const b = (text: string): CardLine => ({ text, bold: true });
	const r = (text: string): CardLine => ({ text, bold: false });
	const linePx = input.linePx ?? CARD_LINE_PX;
	const thickness = (line: CardLine) =>
		line.bold ? linePx : (linePx * CARD_TIME_FONT_PX) / CARD_LINE_PX;
	const withRange: [CardVariant, CardLine[]] = ['VR', [b(code), r(`${start}–${end}`)]];
	const ladders: Record<typeof want, [CardVariant, CardLine[]][]> = {
		range: [withRange],
		time: [withRange, ['VS', [b(code), r(start)]]],
		class: [
			['VC', [b(code)]],
			['V2', [b(dept), b(number)]],
			['V1', [b(dept)]],
		],
	};
	const candidates = ladders[want];
	for (const [variant, lines] of candidates) {
		const across =
			lines.reduce((sum, line) => sum + thickness(line), 0) + 2 * CARD_PAD_X_VERTICAL <=
			input.widthPx + 0.01;
		for (const padY of [CARD_PAD_Y, CARD_PAD_Y_TIGHT]) {
			// Up to 0.5px over (the last glyph's side bearing) only with the tight padding
			const slack = padY === CARD_PAD_Y_TIGHT ? 0.5 : 0.01;
			const along = lines.every(
				(line) => measure(line.text, line.bold) + 2 * padY <= input.heightPx + slack
			);
			if (across && along) {
				return { variant, lines, tight: padY === CARD_PAD_Y_TIGHT, narrow: true, vertical: true };
			}
		}
	}
	return null;
}

/**
 * Too narrow for any horizontal text, and no room for a rotated time: VC "COS 226" along the
 * height, else V2 "COS" | "226" when two columns fit across, else V1 "COS". When V1 is too
 * long at 11px it steps down 1px at a time to the largest size that fits (down to 8px); when
 * even 8px is too long, the department's initial at 8px (the full name is in the hover label).
 */
function chooseVerticalText(input: CardFitInput, measure: MeasureText): CardText {
	const b = (text: string): CardLine => ({ text, bold: true });
	const linePx = input.linePx ?? CARD_LINE_PX;
	const rotated = chooseRotatedText(input, measure, 'class');
	if (rotated) {
		return rotated;
	}
	// V1 smaller, 1px at a time (measured as size/11 of its 11px length, on a line that size)
	const dept11 = measure(input.dept, true);
	for (let fontPx = CARD_LINE_PX - 1; fontPx >= CARD_MIN_FONT_PX; fontPx--) {
		const along = (dept11 * fontPx) / CARD_LINE_PX + 2 * CARD_PAD_Y_TIGHT <= input.heightPx + 0.5;
		const across =
			(linePx * fontPx) / CARD_LINE_PX + 2 * CARD_PAD_X_VERTICAL <= input.widthPx + 0.01;
		if (along && across) {
			return {
				variant: 'V1',
				lines: [b(input.dept)],
				tight: true,
				narrow: true,
				vertical: true,
				fontPx,
			};
		}
	}
	// The initial, upright at 8px: one letter, never cut mid-glyph
	return {
		variant: 'I',
		lines: [b(input.dept.charAt(0))],
		tight: true,
		narrow: true,
		fontPx: CARD_MIN_FONT_PX,
		...(CARD_MIN_FONT_PX + 2 * CARD_PAD_Y_TIGHT > input.heightPx + 0.5 ? { overflows: true } : {}),
	};
}

/** In the browser: canvas text measuring with the card's font, cached per string. */
export function createCanvasMeasure(
	fontFamily: string,
	// Extra px per character and per space (the user's text-spacing overrides, WCAG 1.4.12)
	spacing: { letter: number; word: number } = { letter: 0, word: 0 }
): MeasureText {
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
			width =
				context.measureText(text).width +
				spacing.letter * text.length +
				spacing.word * (text.split(' ').length - 1);
			cache.set(key, width);
		}
		return width;
	};
}
