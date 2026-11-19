// Per-course colors for the calendar (grid cards, Selected Courses bars, search card headers)
// and the dashboard chips. Each course has one fixed color everywhere: its own slot, a hash of
// its code (preferredSlot), on every calendar, page and reload. Two courses on one calendar can
// share a color.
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

// Tailwind CSS v3 500s (red ... pink) plus purple-400. Indigo replaces sky and purple-400
// replaces rose so the darkened colors stay MIN_SLOT_DISTANCE apart. Slot order is the table
// order: a new hue takes the old one's place.
export const COURSE_PALETTE: readonly string[] = [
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

// Smallest OKLab distance between any two solid (darkened) palette colors
export const MIN_SLOT_DISTANCE = 0.055;

// White text on picked (solid) course colors reaches at least this
export const WHITE_TEXT_TARGET = 4.6;

// 45° stripes for unresolved courses: 6px of tint then a 5px band (11px period)
const STRIPE_TINT_PX = 6;
const STRIPE_PERIOD_PX = 11;

const normalizeSlot = (slot: number) =>
	((Math.trunc(slot) % COURSE_PALETTE.length) + COURSE_PALETTE.length) % COURSE_PALETTE.length;

const stopsCache = new Map<string, GradientStops>();

// The solid gradient stops of a palette slot (white text >= WHITE_TEXT_TARGET on both)
export function getSlotColors(slot: number, options: { muted?: boolean } = {}): GradientStops {
	const index = normalizeSlot(slot);
	const key = `${index}|${options.muted ? 'muted' : ''}`;
	let stops = stopsCache.get(key);
	if (!stops) {
		stops = safeGradientStops(COURSE_PALETTE[index], {
			target: WHITE_TEXT_TARGET,
			muted: options.muted,
		});
		stopsCache.set(key, stops);
	}
	return stops;
}

// Four color levels, the same on calendar blocks and Selected Courses bars. Text is white at
// every level. Picked vs unpicked is per section type.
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
		return { c1, c2, striped: false };
	}
	if (level === 4) {
		// The solid, darkened further where needed to be a clear step below the rest color
		const rest = getLevelColors(slot, 3, { muted });
		const c1 = darkerByHoverStep(hexToRgb(rest.c1), hexToRgb(base));
		const c2 = darkerByHoverStep(hexToRgb(rest.c2), hexToRgb(light));
		return { c1, c2, striped: false };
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
		return { c1: rgbToHex(tintRest), c2: rgbToHex(bandRest), striped: true };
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
	return { c1: rgbToHex(tintHover), c2: rgbToHex(bandHover), striped: true };
}

// The colors of one level of a palette slot (cached)
export function getLevelColors(
	slot: number,
	level: CourseLevel,
	options: { muted?: boolean } = {}
): LevelColors {
	const index = normalizeSlot(slot);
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

// How much darker (OKLCH lightness) the highlight ring is than the course's rest color
export const HIGHLIGHT_RING_DARKEN = 0.15;

// Highlight ring: the L3 rest color, HIGHLIGHT_RING_DARKEN darker in OKLCH L (same on striped blocks)
export function getHighlightRingColor(slot: number): string {
	const rest = getLevelColors(slot, 3).c1;
	return rgbToHex(shiftLightness(hexToRgb(rest), -HIGHLIGHT_RING_DARKEN));
}

// Inline style of something drawn in a course's color. The colors go through registered
// custom properties (Calendar.scss @property), so a level change transitions smoothly.
export type CourseLook = {
	'--course-c1': string;
	'--course-c2': string;
	backgroundColor: string;
	backgroundImage: string;
	color: string;
};

// How something drawn in a course's color looks at a level
export function getCourseLook(
	slot: number,
	options: { level: CourseLevel; muted?: boolean; angle?: number }
): CourseLook {
	const { level, muted = false, angle = 135 } = options;
	const colors = getLevelColors(slot, level, { muted });
	const backgroundImage = colors.striped
		? `repeating-linear-gradient(45deg, var(--course-c1) 0px, var(--course-c1) ${STRIPE_TINT_PX}px, var(--course-c2) ${STRIPE_TINT_PX}px, var(--course-c2) ${STRIPE_PERIOD_PX}px)`
		: `linear-gradient(${angle}deg, var(--course-c1), var(--course-c2))`;
	return {
		'--course-c1': colors.c1,
		'--course-c2': colors.c2,
		backgroundColor: colors.c1,
		backgroundImage,
		color: '#ffffff',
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

/** A course's own slot, from its code: its color on every page, calendar and reload. */
export function preferredSlot(code: string): number {
	return hashString(code) % COURSE_PALETTE.length;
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

export function getPrimaryColor(id: string | number, code?: string) {
	return getSlotColors(preferredSlot(chipCode(id, code))).base;
}

export function getSecondaryColor(id: string | number, code?: string) {
	return getSlotColors(preferredSlot(chipCode(id, code))).light;
}
