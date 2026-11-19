// Per-course colors for the calendar (grid cards, Selected Courses bars, search card headers)
// and the dashboard chips. Each course has one fixed color everywhere: its own slot, a hash of
// its code (preferredSlot), on every calendar, page and reload. Two courses on one calendar can
// share a color.
//
// Two themes share the 12 slots. 'light' (in use): mid-tone fills with a dark same-hue ink.
// 'dark': the heavier colors with white text, kept for a future night mode.
import {
	WHITE,
	contrastRatio,
	hexToRgb,
	mixRgb,
	rgbToHex,
	safeGradientStops,
	scaleChroma,
	shiftLightness,
	type GradientStops,
	type RGB,
} from './colorMath';

export type CourseTheme = 'light' | 'dark';

// The theme the app uses. 'dark' is for night mode, once the app has one.
export const COURSE_THEME: CourseTheme = 'light';

// Number of color slots. Slot order is the table order in both themes:
// a new hue takes the old one's place.
export const COURSE_SLOT_COUNT = 12;

// ---------------------------------------------------------------------------
// Dark theme (night mode, not in use yet): the heavier colors with white text
// ---------------------------------------------------------------------------

// Tailwind CSS v3 500s (red ... pink) plus purple-400. Indigo replaces sky and purple-400
// replaces rose so the darkened colors stay MIN_SLOT_DISTANCE apart.
export const COURSE_PALETTE_DARK: readonly string[] = [
	'#ef4444',
	'#f97316',
	'#f59e0b',
	'#84cc16',
	'#10b981',
	'#06b6d4',
	'#6366f1',
	'#3b82f6',
	'#8b5cf6',
	'#d946ef',
	'#ec4899',
	'#c084fc',
];

// Smallest OKLab distance between any two solid (darkened) dark-theme colors
export const MIN_SLOT_DISTANCE = 0.055;

// White text on picked (solid) course colors reaches at least this
export const WHITE_TEXT_TARGET = 4.6;

// 45° stripes for unresolved courses: 6px of tint then a 5px band (11px period)
const STRIPE_TINT_PX = 6;
const STRIPE_PERIOD_PX = 11;

const normalizeSlot = (slot: number) =>
	((Math.trunc(slot) % COURSE_SLOT_COUNT) + COURSE_SLOT_COUNT) % COURSE_SLOT_COUNT;

const stopsCache = new Map<string, GradientStops>();

// The solid gradient stops of a palette slot (white text >= WHITE_TEXT_TARGET on both)
export function getSlotColors(slot: number, options: { muted?: boolean } = {}): GradientStops {
	const index = normalizeSlot(slot);
	const key = `${index}|${options.muted ? 'muted' : ''}`;
	let stops = stopsCache.get(key);
	if (!stops) {
		stops = safeGradientStops(COURSE_PALETTE_DARK[index], {
			target: WHITE_TEXT_TARGET,
			muted: options.muted,
		});
		stopsCache.set(key, stops);
	}
	return stops;
}

// Four color levels, the same on calendar blocks and Selected Courses bars. Picked vs
// unpicked is per section type. Dark theme (below): white text at every level.
// Light theme: see COURSE_PALETTE_LIGHT.
//   L1  unpicked at rest: soft stripes; white text >= 4.5:1 on both parts, which are only
//       UNPICKED_BAND_RATIO apart, so the pattern stays visible but quiet behind the text
//   L2  unpicked highlighted: the same stripes, each part HOVER_STEP darker
//   L3  picked at rest: as light as white text allows (>= WHITE_TEXT_TARGET)
//   L4  picked highlighted: the solid color, at least HOVER_STEP darker than L3
export type CourseLevel = 1 | 2 | 3 | 4;

// White text on both stripe parts (WCAG 2.2 SC 1.4.3, 4.5:1 for small text; text over a
// pattern is measured against its worst part, the lighter band)
export const UNPICKED_WHITE_TARGET = 4.5;
// Luminance contrast between the two stripe parts: low, so the pattern doesn't fight the text,
// but kept as a visible cue that the course is unresolved (SC 1.4.1, not color alone)
export const UNPICKED_BAND_RATIO = 1.1;
// Unpicked colors keep this share of the course color's chroma. White text holds both levels
// at about the same lightness, so the lower saturation (with the stripes) is what tells
// unpicked from picked
export const UNPICKED_CHROMA = 0.7;
// Rest -> highlight step: each hover stop has at least this luminance contrast with its rest stop
export const HOVER_STEP = 1.6;

export type LevelColors = {
	// Gradient stops (L3, L4) or tint and stripe band (L1, L2)
	c1: string;
	c2: string;
	striped: boolean;
	// Text color, and the outline ('transparent' for none)
	ink: string;
	border: string;
};

const levelCache = new Map<string, LevelColors>();

// The color lifted (OKLCH L, hue kept) as far as `passes` holds on the rounded hex
function lightestFor(color: RGB, passes: (rgb: RGB) => boolean): RGB {
	let best = color;
	for (let lift = 0.005; lift <= 0.6; lift += 0.005) {
		const candidate = hexToRgb(rgbToHex(shiftLightness(color, lift)));
		if (!passes(candidate)) {
			break;
		}
		best = candidate;
	}
	return best;
}

// `start` darkened until it is at least HOVER_STEP from `rest`
function darkerByHoverStep(rest: RGB, start: RGB): string {
	let c = start;
	for (let i = 0; i < 150 && contrastRatio(rest, c) < HOVER_STEP; i++) {
		c = hexToRgb(rgbToHex(shiftLightness(c, -0.005)));
	}
	return rgbToHex(c);
}

function computeLevel(slot: number, level: CourseLevel, muted: boolean): LevelColors {
	const { base, light } = getSlotColors(slot, { muted });
	const baseRgb = hexToRgb(base);
	if (level === 3) {
		// Each stop as light as white text allows (the light stop already is)
		const [c1, c2] = [base, light].map((hex) =>
			rgbToHex(lightestFor(hexToRgb(hex), (rgb) => contrastRatio(WHITE, rgb) >= WHITE_TEXT_TARGET))
		);
		return { c1, c2, striped: false, ink: '#ffffff', border: 'transparent' };
	}
	if (level === 4) {
		// The solid, darkened further where needed to be a clear step below the rest color
		const rest = getLevelColors(slot, 3, { muted, theme: 'dark' });
		const c1 = darkerByHoverStep(hexToRgb(rest.c1), hexToRgb(base));
		const c2 = darkerByHoverStep(hexToRgb(rest.c2), hexToRgb(light));
		return { c1, c2, striped: false, ink: '#ffffff', border: 'transparent' };
	}
	// Unpicked: a softer tint of the course color (mixed with white). White text caps the
	// luminance at the picked rest color's, so unpicked differs from picked by its lower
	// saturation (UNPICKED_CHROMA) and the stripe pattern, not by lightness.
	const softBase = scaleChroma(baseRgb, UNPICKED_CHROMA);
	const mixed = (share: number) => hexToRgb(rgbToHex(mixRgb(softBase, WHITE, share)));
	const lowestShare = (passes: (rgb: RGB) => boolean) => {
		for (let share = 0.2; share <= 1; share += 0.005) {
			if (passes(mixed(share))) {
				return share;
			}
		}
		return 1;
	};
	// Lighter band: as light as white text allows. Tint: the same mix, just enough darker
	const bandRest = mixed(lowestShare((rgb) => contrastRatio(WHITE, rgb) >= UNPICKED_WHITE_TARGET));
	const tintRest = mixed(
		lowestShare(
			(rgb) =>
				contrastRatio(WHITE, rgb) >= UNPICKED_WHITE_TARGET &&
				contrastRatio(bandRest, rgb) >= UNPICKED_BAND_RATIO
		)
	);
	if (level === 1) {
		return {
			c1: rgbToHex(tintRest),
			c2: rgbToHex(bandRest),
			striped: true,
			ink: '#ffffff',
			border: 'transparent',
		};
	}
	// Hover: the band HOVER_STEP darker, and the tint the same small step below it again
	const bandHover = hexToRgb(darkerByHoverStep(bandRest, bandRest));
	let tintHover = bandHover;
	for (
		let i = 0;
		i < 150 &&
		(contrastRatio(bandHover, tintHover) < UNPICKED_BAND_RATIO ||
			contrastRatio(tintRest, tintHover) < HOVER_STEP);
		i++
	) {
		tintHover = hexToRgb(rgbToHex(shiftLightness(tintHover, -0.005)));
	}
	return {
		c1: rgbToHex(tintHover),
		c2: rgbToHex(bandHover),
		striped: true,
		ink: '#ffffff',
		border: 'transparent',
	};
}

// ---------------------------------------------------------------------------
// Light theme (in use): Google Calendar's event colors as mid-tones, with a dark same-hue ink
// ---------------------------------------------------------------------------
//   L1  unpicked at rest: the lightest, clearly visible stripes (tint and band ~1.3:1 apart)
//   L2  unpicked highlighted: the same stripes, a step deeper
//   L3  picked at rest: a solid mid-tone, deeper than L2 on average
//   L4  picked highlighted: a clearly deeper mid-tone (>= 1.25:1 from L3), plus the raise
// The ink passes 4.5:1 (WCAG) and APCA Lc 60 on every part of every level, the darker stripe
// part included; the border is the L3 color 0.16 darker (OKLCH L). APCA Lc 60 with a dark
// ink is what keeps L4 at OKLCH L >= 0.775, so the colors can't get deeper than this with
// dark text. Made in OKLCH from Google Calendar's colors (Tomato, Tangerine, Banana, Sage,
// Basil, Peacock, Blueberry, Lavender, Grape, Flamingo, Graphite; a deeper Peacock fills the
// 12th slot), hues nudged just enough that every two slots stay LIGHT_MIN_DISTANCE apart.
// Graphite (grey) is no course's slot (GREY_SLOT). Generated, then frozen here so a designer can
// adjust a slot by hand; courseColors.test.ts checks every rule.

export type LightSlot = {
	l1: readonly [string, string];
	l2: readonly [string, string];
	l3: readonly [string, string];
	l4: readonly [string, string];
	ink: string;
	border: string;
};

export const COURSE_PALETTE_LIGHT: readonly LightSlot[] = [
	// Tomato
	{
		l1: ['#ffc8bf', '#ffedea'],
		l2: ['#ffb4a8', '#ffd9d2'],
		l3: ['#ffb5aa', '#ffbeb3'],
		l4: ['#ff9384', '#ff9c8d'],
		ink: '#310a07',
		border: '#ee6859',
	},
	// Tangerine
	{
		l1: ['#ffcaaa', '#ffeee4'],
		l2: ['#ffb689', '#ffdac5'],
		l3: ['#ffba90', '#ffc19b'],
		l4: ['#ff9855', '#ffa063'],
		ink: '#341400',
		border: '#e57722',
	},
	// Banana
	{
		l1: ['#f1d189', '#fff0d1'],
		l2: ['#e3c37b', '#f6dfae'],
		l3: ['#f0c76a', '#f4cd75'],
		l4: ['#d8b051', '#dcb55d'],
		ink: '#312300',
		border: '#bd9428',
	},
	// Sage
	{
		l1: ['#bfe1a6', '#e5fad6'],
		l2: ['#b1d298', '#d4ebc2'],
		l3: ['#b4dd93', '#bae19b'],
		l4: ['#9cc57b', '#a2c983'],
		ink: '#1d3401',
		border: '#81aa5e',
	},
	// Basil
	{
		l1: ['#9fe5ca', '#d4fdec'],
		l2: ['#91d6bb', '#beeeda'],
		l3: ['#89e3c1', '#91e6c6'],
		l4: ['#70cbaa', '#7aceaf'],
		ink: '#003728',
		border: '#4fb08f',
	},
	// Peacock
	{
		l1: ['#8ee1ff', '#e0f6ff'],
		l2: ['#80d3f1', '#b6ebff'],
		l3: ['#7cddff', '#8ce1ff'],
		l4: ['#55c6eb', '#61caed'],
		ink: '#003241',
		border: '#27abd1',
	},
	// Blueberry
	{
		l1: ['#c8d4ff', '#edf1ff'],
		l2: ['#b5c4ff', '#d8e1ff'],
		l3: ['#bbcaff', '#c2cfff'],
		l4: ['#9eb1ff', '#a4b6ff'],
		ink: '#19204b',
		border: '#8194e7',
	},
	// Cobalt (a deeper Peacock, for the blue slot)
	{
		l1: ['#b1dbff', '#e7f4ff'],
		l2: ['#93cdff', '#cae6ff'],
		l3: ['#a2d4ff', '#aad8ff'],
		l4: ['#6dbeff', '#79c2ff'],
		ink: '#002b49',
		border: '#41a3ed',
	},
	// Lavender
	{
		l1: ['#dccefb', '#f3efff'],
		l2: ['#cec0ed', '#e6ddfd'],
		l3: ['#d4c2fa', '#d7c7fc'],
		l4: ['#bcabe2', '#c1b0e4'],
		ink: '#281842',
		border: '#a18fc7',
	},
	// Grape
	{
		l1: ['#febfff', '#ffeaff'],
		l2: ['#f5aef6', '#ffd3ff'],
		l3: ['#fda8ff', '#feb2ff'],
		l4: ['#e890eb', '#eb97ed'],
		ink: '#230a24',
		border: '#cb71ce',
	},
	// Flamingo
	{
		l1: ['#ffc5d2', '#ffecf0'],
		l2: ['#f6b4c3', '#ffd7df'],
		l3: ['#ffb4c5', '#ffbccb'],
		l4: ['#ec9bae', '#efa1b3'],
		ink: '#340a18',
		border: '#d07e92',
	},
	// Graphite
	{
		l1: ['#d5d5d5', '#f2f2f2'],
		l2: ['#c7c7c7', '#e2e2e2'],
		l3: ['#cdcdcd', '#d1d1d1'],
		l4: ['#b6b6b6', '#bababa'],
		ink: '#1f1f1f',
		border: '#9b9b9b',
	},
];

// Smallest OKLab distance between any two picked (L3) light colors
export const LIGHT_MIN_DISTANCE = 0.035;
// Picked hover vs picked rest, per stop
export const LIGHT_HOVER_STEP = 1.25;
// Contrast between the two stripe parts: clearly visible, the ink still passing on both
export const LIGHT_BAND_RATIO_MIN = 1.25;
export const LIGHT_BAND_RATIO_MAX = 1.4;

function lightLevel(slot: number, level: CourseLevel): LevelColors {
	const colors = COURSE_PALETTE_LIGHT[slot];
	const [c1, c2] = [colors.l1, colors.l2, colors.l3, colors.l4][level - 1];
	return { c1, c2, striped: level <= 2, ink: colors.ink, border: colors.border };
}

// The colors of one level of a palette slot (cached). `muted` applies to the dark theme only.
export function getLevelColors(
	slot: number,
	level: CourseLevel,
	options: { muted?: boolean; theme?: CourseTheme } = {}
): LevelColors {
	const index = normalizeSlot(slot);
	const theme = options.theme ?? COURSE_THEME;
	if (theme === 'light') {
		return lightLevel(index, level);
	}
	const key = `${index}|${level}|${options.muted ? 'muted' : ''}`;
	let colors = levelCache.get(key);
	if (!colors) {
		colors = computeLevel(index, level, Boolean(options.muted));
		levelCache.set(key, colors);
	}
	return colors;
}

// The level of a block or bar: unpicked (striped) or picked, at rest or highlighted
export function courseLevel(striped: boolean, highlighted: boolean): CourseLevel {
	if (striped) {
		return highlighted ? 2 : 1;
	}
	return highlighted ? 4 : 3;
}

// How much darker (OKLCH lightness) the highlight ring is than the course's rest color.
// The light theme needs a bigger step to stand out from its border (L3 - 0.16).
export const HIGHLIGHT_RING_DARKEN = 0.15;
export const HIGHLIGHT_RING_DARKEN_LIGHT = 0.3;

// Highlight ring: the L3 rest color, darker in OKLCH L (same on striped blocks)
export function getHighlightRingColor(slot: number, theme: CourseTheme = COURSE_THEME): string {
	const rest = getLevelColors(slot, 3, { theme }).c1;
	const darken = theme === 'light' ? HIGHLIGHT_RING_DARKEN_LIGHT : HIGHLIGHT_RING_DARKEN;
	return rgbToHex(shiftLightness(hexToRgb(rest), -darken));
}

// Inline style of something drawn in a course's color. The colors go through registered
// custom properties (Calendar.scss @property), so a level change transitions smoothly.
export type CourseLook = {
	'--course-c1': string;
	'--course-c2': string;
	'--course-border': string;
	backgroundColor: string;
	backgroundImage: string;
	color: string;
};

// How something drawn in a course's color looks at a level
export function getCourseLook(
	slot: number,
	options: { level: CourseLevel; muted?: boolean; angle?: number; theme?: CourseTheme }
): CourseLook {
	const { level, muted = false, angle = 135, theme } = options;
	const colors = getLevelColors(slot, level, { muted, theme });
	const backgroundImage = colors.striped
		? `repeating-linear-gradient(45deg, var(--course-c1) 0px, var(--course-c1) ${STRIPE_TINT_PX}px, var(--course-c2) ${STRIPE_TINT_PX}px, var(--course-c2) ${STRIPE_PERIOD_PX}px)`
		: `linear-gradient(${angle}deg, var(--course-c1), var(--course-c2))`;
	return {
		'--course-c1': colors.c1,
		'--course-c2': colors.c2,
		'--course-border': colors.border,
		backgroundColor: colors.c1,
		backgroundImage,
		color: colors.ink,
	};
}

// ---------------------------------------------------------------------------
// Assignment
// ---------------------------------------------------------------------------

// A course to color: its guid on the calendar, and its own code, which picks its slot
export type ColorableCourse = { guid: string; code: string };

/** Small stable string hash (FNV-1a), so a course has the same slot everywhere. */
function hashString(text: string): number {
	let hash = 0x811c9dc5;
	for (let i = 0; i < text.length; i++) {
		hash ^= text.charCodeAt(i);
		hash = Math.imul(hash, 0x01000193);
	}
	return hash >>> 0;
}

// The last slot (Graphite in the light theme) is grey: no course's own slot (preferredSlot)
export const GREY_SLOT = COURSE_SLOT_COUNT - 1;

/** A course's own slot, from its code: its color on every page, calendar and reload. */
export function preferredSlot(code: string): number {
	// Never the grey slot
	return hashString(code) % (COURSE_SLOT_COUNT - 1);
}

// Slot of every course on one calendar: each course's own slot (preferredSlot), so a course has
// the same color on every calendar, after a reload, on its search card, hover ghost and
// dashboard chip. Two courses can share a color (decision: one color per course).
export function assignCourseSlots(courses: readonly ColorableCourse[]): Map<string, number> {
	return new Map(courses.map((course) => [course.guid, preferredSlot(course.code)]));
}

/** "COS 217" from a course. */
export function courseCode(course: { department_code: string; catalog_number: number | string }) {
	return `${course.department_code} ${course.catalog_number}`;
}

// ---------------------------------------------------------------------------
// Dashboard chips (no calendar there): the course's preferred slot, by its own code
// ---------------------------------------------------------------------------

// Chip ids are `${course_id}|${crosslistings}`. Pass the course's own code when known: the
// first crosslisting can be another department's listing.
function chipCode(id: string | number, code?: string): string {
	if (code) {
		return code;
	}
	return (String(id).split('|')[1] ?? '').split('/')[0].trim();
}

// Picked-at-rest colors (L3), like a picked block on the calendar
export function getPrimaryColor(id: string | number, code?: string) {
	return getLevelColors(preferredSlot(chipCode(id, code)), 3).c1;
}

export function getSecondaryColor(id: string | number, code?: string) {
	return getLevelColors(preferredSlot(chipCode(id, code)), 3).c2;
}

// The chip's text color (dark ink in the light theme, white in the dark theme)
export function getChipInk(id: string | number, code?: string) {
	return getLevelColors(preferredSlot(chipCode(id, code)), 3).ink;
}

export function getChipBorder(id: string | number, code?: string) {
	return getLevelColors(preferredSlot(chipCode(id, code)), 3).border;
}
