// Fit-based card text: from the room a block has (duration x px per hour, lane width), the
// richest variant that fits with the current font, in this order (from a real-render matrix):
// A "COS 226 P01"/"10:40–12:00", A3 class wrapped, AW and NW the range wrapped too, N5 the
// start and end stacked (no dash: too wide with it), B/B3/N4
// with the start time only, C/D/N3 without a time, E "COS 226", F "COS"/"226".
// Only when no upright text fits (very narrow lanes), or the grid turns the whole overlapping
// slot (one orientation per slot): the same ladder turned a quarter turn (top to bottom, the
// first line on the right), each line a column along the block's height, never mixed with
// upright labels; then V1 the department alone. Lanes under 13px (no 11px rotated column): S,
// the department upright one letter per line, then the number ("E/C/O" "5/3/9"), 11 to 8px.
// Text stays 11px whenever it fits; only when V1 is too long at 11px does it step down 1px at
// a time (10, 9, 8px: `fontPx`) to the largest size that fits. Below 8px, I: the department's
// initial at 8px. Never blank, never cut. The section never shows without the class.
// Padding 3px/6px (rotated: 3px/1px), tighter only when it helps.

export type CardVariant =
	| 'A'
	| 'A3'
	| 'AW'
	| 'NW'
	| 'N5'
	| 'B'
	| 'B3'
	| 'N4'
	| 'C'
	| 'D'
	| 'N3'
	| 'E'
	| 'F'
	| 'RA'
	| 'RB'
	| 'V1'
	| 'S'
	| 'I';
/**
 * `tail`: regular-weight text after the bold text in the same line (rotated RA/RB: the time
 * after the class in one column, as "AAS 339 S01 · 1:30–2:50").
 */
export type CardLine = { text: string; bold: boolean; tail?: string };

/** Between a rotated line's class and its time */
export const CARD_TAIL_SEPARATOR = ' · ';

/** A line's length along the text: its text, then its tail (regular) if any */
export const lineLength = (line: CardLine, measure: MeasureText) =>
	measure(line.text, line.bold) +
	(line.tail ? measure(`${CARD_TAIL_SEPARATOR}${line.tail}`, false) : 0);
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
	/** S: one upright character per line (at `fontPx`); the number starts at `stackBreak`. */
	letters?: boolean;
	stackBreak?: number;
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
/** S: the gap between the department's letters and the number's digits. */
export const CARD_LETTER_GAP_PX = 3;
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
	/**
	 * One orientation per overlapping slot (the grid decides, `slotOrientation`): 'rotated'
	 * turns the whole card even if upright text would fit; 'letters' stacks upright letters
	 * first. Default 'auto': upright when anything upright fits.
	 */
	orientation?: CardOrientation;
};

export type CardOrientation = 'auto' | 'rotated' | 'letters';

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
		// The range stacked without its dash, when "10:15–" is too wide but "10:15" fits
		['N5', [b(dept), b(number), b(section), r(start), r(end)]],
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

/** A time line is the only regular (not bold) line. */
const hasTime = (lines: CardLine[]) => lines.some((line) => !line.bold);

/** The richest card text that fits the block (see the order above). */
export function chooseCardText(
	input: CardFitInput,
	measure: MeasureText = estimateTextWidth
): CardText {
	if (input.orientation === 'rotated' || input.orientation === 'letters') {
		return chooseVerticalText(input, measure);
	}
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
	// Normal side padding first. The narrow 2px sides only when that gains a time line (or
	// any text at all): e.g. a 50-min block in two lanes keeps "COS 226 P01" / its range.
	const normal = firstFit(CARD_PAD_X);
	let chosen = normal ? { ...normal, narrow: false } : null;
	if (!normal || !hasTime(normal.lines)) {
		const narrow = firstFit(CARD_PAD_X_NARROW);
		if (narrow && (!normal || narrow.index < normal.index)) {
			chosen = { ...narrow, narrow: true };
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
 * Rotated columns (top to bottom, the first line in the rightmost column). Each column is as
 * thick as its line: bold lines 11px (`linePx`), the time line 10px (10/11 of it), plus 1px at
 * each side; each line, plus the top and bottom padding, must fit along the height (3px ends
 * exactly, or 1px ends with up to 0.5px over: the last glyph's side bearing).
 */
function fitRotated(
	input: CardFitInput,
	measure: MeasureText,
	variant: CardVariant,
	lines: CardLine[]
): CardText | null {
	const linePx = input.linePx ?? CARD_LINE_PX;
	const thickness = (line: CardLine) =>
		line.bold ? linePx : (linePx * CARD_TIME_FONT_PX) / CARD_LINE_PX;
	const across =
		lines.reduce((sum, line) => sum + thickness(line), 0) + 2 * CARD_PAD_X_VERTICAL <=
		input.widthPx + 0.01;
	if (!across) {
		return null;
	}
	for (const padY of [CARD_PAD_Y, CARD_PAD_Y_TIGHT]) {
		const slack = padY === CARD_PAD_Y_TIGHT ? 0.5 : 0.01;
		if (lines.every((line) => lineLength(line, measure) + 2 * padY <= input.heightPx + slack)) {
			return { variant, lines, tight: padY === CARD_PAD_Y_TIGHT, narrow: true, vertical: true };
		}
	}
	return null;
}

/** S: the department upright, one letter per line, then the number if it fits (11 to 8px). */
function fitLetters(input: CardFitInput, measure: MeasureText): CardText | null {
	const linePx = input.linePx ?? CARD_LINE_PX;
	const { dept, number } = input;
	const room = input.widthPx - 2 * CARD_PAD_X_VERTICAL;
	for (const withNumber of [true, false]) {
		const chars = [...(withNumber ? dept + number : dept)];
		for (let size = CARD_LINE_PX; size >= CARD_MIN_FONT_PX; size--) {
			const wide = chars.every(
				(char) => (measure(char, true) * size) / CARD_LINE_PX <= room + 0.01
			);
			const tall =
				(chars.length * linePx * size) / CARD_LINE_PX +
					(withNumber ? CARD_LETTER_GAP_PX : 0) +
					2 * CARD_PAD_Y_TIGHT <=
				input.heightPx + 0.5;
			if (wide && tall) {
				return {
					variant: 'S',
					lines: chars.map((text) => ({ text, bold: true })),
					tight: true,
					narrow: true,
					fontPx: size,
					letters: true,
					...(withNumber ? { stackBreak: dept.length } : {}),
				};
			}
		}
	}
	return null;
}

/**
 * Rotated cards (no upright text fits, or the slot is rotated): the same ladder as upright
 * text, turned a quarter turn, each line a column (class/section 11px thick, time 10px, 1px
 * sides; each line along the height). Then V1 the department alone, stepping down to 8px; S
 * stacked letters; I the initial at 8px.
 */
function chooseVerticalText(input: CardFitInput, measure: MeasureText): CardText {
	const b = (text: string): CardLine => ({ text, bold: true });
	const linePx = input.linePx ?? CARD_LINE_PX;
	// Stacked upright letters first: in a slot of lanes all under 13px, or (auto) in a lane too
	// narrow for an 11px rotated column
	const lettersFirst =
		input.orientation === 'letters' ||
		(input.orientation !== 'rotated' && input.widthPx < linePx + 2 * CARD_PAD_X_VERTICAL);
	if (lettersFirst) {
		const letters = fitLetters(input, measure);
		if (letters) {
			return letters;
		}
	}
	// The upright ladder turned a quarter turn: each line a column (A "COS 226 P01" | its
	// range, ..., E "COS 226", F "COS" | "226"), then V1 the department alone. Lanes too narrow
	// for a second (time) column keep the time in the class's column: RA "AAS 339 S01 · 1:30–2:50"
	// after A, RB "COS 240 L01 · 2:55" (the start only) after B.
	const full = `${input.dept} ${input.number} ${input.section}`;
	const ladder: [CardVariant, CardLine[]][] = [];
	for (const candidate of cardCandidates(input)) {
		ladder.push(candidate);
		if (candidate[0] === 'A') {
			ladder.push(['RA', [{ text: full, bold: true, tail: `${input.start}–${input.end}` }]]);
		}
		if (candidate[0] === 'B') {
			ladder.push(['RB', [{ text: full, bold: true, tail: input.start }]]);
		}
	}
	ladder.push(['V1', [b(input.dept)]]);
	for (const [variant, lines] of ladder) {
		const chosen = fitRotated(input, measure, variant, lines);
		if (chosen) {
			return chosen;
		}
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
	if (!lettersFirst) {
		const letters = fitLetters(input, measure);
		if (letters) {
			return letters;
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

/** Whether a card is drawn turned (rotated columns, stacked letters or the initial). */
export const isTurned = (text: CardText) =>
	Boolean(text.vertical || text.letters || text.variant === 'I');

/**
 * One orientation per overlapping slot (owner: never some upright and some sideways side by
 * side). All upright when every block fits upright text; else every block turns: stacked
 * letters when every lane is under 13px (too narrow for an 11px rotated column), otherwise
 * rotated text (stacked letters then only where nothing rotated fits).
 */
export function slotOrientation(inputs: CardFitInput[], measure: MeasureText): CardOrientation {
	const auto = inputs.map((input) => ({ ...input, orientation: 'auto' as const }));
	if (!auto.some((input) => isTurned(chooseCardText(input, measure)))) {
		return 'auto';
	}
	const allUnder13 = auto.every(
		(input) => input.widthPx < (input.linePx ?? CARD_LINE_PX) + 2 * CARD_PAD_X_VERTICAL
	);
	return allUnder13 ? 'letters' : 'rotated';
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
