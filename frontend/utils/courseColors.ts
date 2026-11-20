// Per-course colors for the calendar (grid cards, Selected Courses bars, hover ghosts), and the
// "Lift" gradients below for the dashboard chips and the calendar's search card headers. Each
// course has one fixed color everywhere: its own slot, a hash of its code (preferredSlot), on
// every calendar, page and reload. Two courses on one calendar can share a color.
//
// Two themes share the 12 slots, as plain tables. 'light' (in use): Google Calendar's event
// colors as deep solids with white text, and light stripes with a near-black same-hue ink for
// unpicked sections. 'dark': Tailwind 500s with white text, kept for a future night mode. The tables were generated in OKLCH and frozen; edit a slot by
// hand if needed: courseColors.test.ts checks every rule (contrast, APCA, stripes, hover step,
// level order, distinct slots).

export type CourseTheme = 'light' | 'dark';

// The theme the app uses. 'dark' is for night mode, once the app has one.
export const COURSE_THEME: CourseTheme = 'light';

// Number of color slots. Slot order is the table order in both themes.
export const COURSE_SLOT_COUNT = 12;

// The last slot (Graphite in the light theme) is grey: no course's own slot (preferredSlot)
export const GREY_SLOT = COURSE_SLOT_COUNT - 1;

// 45° stripes for unresolved courses: 6px of tint then a 5px band (11px period)
const STRIPE_TINT_PX = 6;
const STRIPE_PERIOD_PX = 11;

// Four color levels, the same on calendar blocks and Selected Courses bars. Picked vs
// unpicked is per section type.
//   L1  unpicked at rest: stripes (tint, band)
//   L2  unpicked highlighted: the same stripes, a step deeper
//   L3  picked at rest: a solid (two gradient stops)
//   L4  picked highlighted: a clearly deeper solid, plus the raise
export type CourseLevel = 1 | 2 | 3 | 4;

// One row per slot: L1 tint, band, L2 tint, band, L3 stops, L4 stops, then the ink on the
// unpicked stripes (L1/L2), the outline ('-' for none), the highlight ring, and the ink on the
// picked solids (L3/L4)
//
// Light: M1+, Google Calendar's colors as deep solids with white text (>= 5.0:1, APCA Lc 80)
// and light stripes with a near-black same-hue ink (APCA Lc 75). Slots are in a color-blind-safe
// order: neighbouring slots stay >= 0.06 apart in OKLab under
// protanopia, deuteranopia and tritanopia. Graphite is last. Stripes 1.25-1.4:1; L4 >= 1.27:1
// below L3; the ring is L3 0.18 darker (OKLCH L).
const LIGHT_ROWS = [
	'fcdcd1 fffbf9 ebc3b5 fcdcd1 81412b 884730 70311b 763721 140704 62250e 481200 ffffff', // Tomato
	'fad8f1 fffafd e2c1d9 fad8f1 834c77 89517c 723c66 78416c 12070f 65305a 4e1b44 ffffff', // Grape
	'd7e9c7 f7fff1 c0d1b0 d7e9c7 557235 5a783a 456123 4b672a 080d04 3a5517 263f00 ffffff', // Sage
	'cde5fc f9fcff b1ceea cde5fc 205684 275c8b 0d4673 154c7a 040c15 003a65 002644 ffffff', // Cobalt
	'fcdade fffbfb ecc0c5 fcdade 9c5561 a15965 8a4551 8f4955 140709 7c3945 642331 ffffff', // Flamingo
	'eedcfc fdfbff d7c4e6 eedcfc 7d5c95 82619b 6d4c84 725189 0e0813 604077 4a2a5f ffffff', // Lavender
	'c3ecd9 f4fffa acd4c1 c3ecd9 207758 277c5d 0c6649 0d6b4d 020e09 00593e 00402c ffffff', // Basil
	'eee2bd fffcf3 d6caa6 eee2bd 725c0b 786215 5f4c07 665208 0f0b02 524100 3a2d00 ffffff', // Banana
	'bbeaf3 f6fdff a4d2db bbeaf3 0d6875 0e6e7b 095762 0a5d69 000e11 004a54 00333b ffffff', // Peacock
	'faddc0 fffbf8 e2c5a9 faddc0 905f28 96642d 7f4f15 84541b 120902 724301 553000 ffffff', // Tangerine
	'e0e0fc fbfbff c8c8ec e0e0fc 5b5894 615d9a 4c4883 514d89 0a0a15 413c75 2d265e ffffff', // Blueberry
	'e0e3e7 fafcff c9cbcf e0e3e7 676a70 6c6f75 575a60 5c5f65 0b0b0b 4b4e54 36393e ffffff', // Graphite
];

// Dark: Tailwind 500s (red ... pink) plus purple-400, darkened for white text (>= 4.5:1 on
// every part); stripes 1.10-1.12:1; each hover part >= 1.6:1 below its rest part.
const DARK_ROWS = [
	'b3514e b75b58 7b3d3a 85423f dc3034 c64b4e ad0012 a0253b ffffff - 9c0014 ffffff',
	'9d6142 a2694b 6d482a 744f31 b9591f b95b00 8f3c00 874200 ffffff - 7f3500 ffffff',
	'8b683d 917047 654b22 6c5229 9e681a 9d6b00 724c00 6b5200 ffffff - 694100 ffffff',
	'5a773d 637e47 3c5720 435e27 54811c 598100 3c5e00 475d00 ffffff - 315300 ffffff',
	'457962 4e806a 265842 2d5f49 25845f 008564 006145 006152 ffffff - 005539 ffffff',
	'447783 4d7e89 265761 2d5e68 217f93 008193 005d70 005d6f ffffff - 005261 ffffff',
	'6468b6 6c70ba 494d78 4f5380 6062ed 6a69ce 453dc6 5743a8 ffffff - 3c2fb9 ffffff',
	'4870b1 5177b5 2d5375 345a7c 2a70e3 4274c7 004dbb 2b5499 ffffff - 0043a7 ffffff',
	'7961b8 8069bb 5d4678 634c81 8454ee 8460cf 672dc7 7038a7 ffffff - 5c1bba ffffff',
	'a04fac a559b0 7b2f86 83378e be2fd2 b345c3 9300a7 8d1f9d ffffff - 850095 ffffff',
	'ae4f7b b25983 763b65 80406a d42f84 bf4987 a70064 972173 ffffff - 960058 ffffff',
	'8360a6 8968aa 644370 6b4a77 9458cd 8d61b6 7733a6 6e447c ffffff - 68289c ffffff',
];

const parseRows = (rows: string[]) =>
	rows.map((row) => row.split(' ').map((hex) => (hex === '-' ? 'transparent' : `#${hex}`)));
const TABLES: Record<CourseTheme, string[][]> = {
	light: parseRows(LIGHT_ROWS),
	dark: parseRows(DARK_ROWS),
};

export type LevelColors = {
	// Gradient stops (L3, L4) or tint and stripe band (L1, L2)
	c1: string;
	c2: string;
	striped: boolean;
	// Text color, and the outline ('transparent' for none)
	ink: string;
	border: string;
};

const normalizeSlot = (slot: number) =>
	((Math.trunc(slot) % COURSE_SLOT_COUNT) + COURSE_SLOT_COUNT) % COURSE_SLOT_COUNT;

// The colors of one level of a palette slot
export function getLevelColors(
	slot: number,
	level: CourseLevel,
	options: { theme?: CourseTheme } = {}
): LevelColors {
	const row = TABLES[options.theme ?? COURSE_THEME][normalizeSlot(slot)];
	return {
		c1: row[(level - 1) * 2],
		c2: row[(level - 1) * 2 + 1],
		striped: level <= 2,
		ink: level >= 3 ? row[11] : row[8],
		border: row[9],
	};
}

// The level of a block or bar: unpicked (striped) or picked, at rest or highlighted
export function courseLevel(striped: boolean, highlighted: boolean): CourseLevel {
	if (striped) {
		return highlighted ? 2 : 1;
	}
	return highlighted ? 4 : 3;
}

// Highlight ring: a darker shade of the course color, >= 3:1 against the white grid
export function getHighlightRingColor(slot: number, theme: CourseTheme = COURSE_THEME): string {
	return TABLES[theme][normalizeSlot(slot)][10];
}

// Inline style of something drawn in a course's color, through the --course-* custom
// properties that the stylesheets use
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
	options: { level: CourseLevel; angle?: number; theme?: CourseTheme }
): CourseLook {
	const { level, angle = 135, theme } = options;
	const colors = getLevelColors(slot, level, { theme });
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
// "Lift": the dashboard chips (no calendar there)
// ---------------------------------------------------------------------------

// Per slot (light theme order): the picked solid (L3 top stop) over the same hue lifted
// lighter (up to +0.08 OKLCH L, +0.015 C), never below 4.5:1 for white text. Generated by the
// gradient study (design/gradients/src/build.py, proposal A) and frozen; courseColors.test.ts
// checks the contrast.
const LIFT_ROWS = [
	'81412b a15339', // Tomato
	'834c77 a15f92', // Grape
	'557235 5e8037', // Sage
	'205684 2d6da5', // Cobalt
	'9c5561 b15d6c', // Flamingo
	'7d5c95 8e66aa', // Lavender
	'207758 178662', // Basil
	'725c0b 8d7212', // Banana
	'0d6875 0c8292', // Peacock
	'905f28 a36925', // Tangerine
	'5b5894 716db5', // Blueberry
	'676a70 6f7786', // Graphite
];
const LIFT = LIFT_ROWS.map((row) => row.split(' ').map((hex) => `#${hex}`));

/** A slot's Lift stops: top, bottom (white text on both). */
export function getLiftColors(slot: number): { c1: string; c2: string } {
	const [c1, c2] = LIFT[normalizeSlot(slot)];
	return { c1, c2 };
}

/** A slot's Lift as a top-to-bottom gradient, like preview's department gradients. */
export function getLiftGradient(slot: number): string {
	const { c1, c2 } = getLiftColors(slot);
	return `linear-gradient(180deg, ${c1}, ${c2})`;
}

// A calendar search card's header: the course's Lift (its own slot), the same colors as its
// dashboard chip, in the same hue as its blocks on the calendar.
export function getLiftLook(slot: number, angle = 180): CourseLook {
	const { c1, c2 } = getLiftColors(slot);
	return {
		'--course-c1': c1,
		'--course-c2': c2,
		'--course-border': getLevelColors(slot, 3).border,
		backgroundColor: c1,
		backgroundImage: `linear-gradient(${angle}deg, var(--course-c1), var(--course-c2))`,
		color: '#ffffff',
	};
}

// Chip ids are `${course_id}|${crosslistings}`. Pass the course's own code when known: the
// first crosslisting can be another department's listing.
function chipCode(id: string | number, code?: string): string {
	if (code) {
		return code;
	}
	return (String(id).split('|')[1] ?? '').split('/')[0].trim();
}

/** A dashboard chip's slot: the course's preferred slot, by its own code. */
export function chipSlot(id: string | number, code?: string): number {
	return preferredSlot(chipCode(id, code));
}

// The chip's gradient stops (Item draws them top to bottom, with white text)
export function getPrimaryColor(id: string | number, code?: string) {
	return getLiftColors(chipSlot(id, code)).c1;
}

export function getSecondaryColor(id: string | number, code?: string) {
	return getLiftColors(chipSlot(id, code)).c2;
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
