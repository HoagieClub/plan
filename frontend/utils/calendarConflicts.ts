/**
 * Pure helpers for the weekly calendar: time parsing, grid rows, schedule
 * conflicts, pre-add "does this course fit" checks, and side-by-side layout.
 *
 * Nothing in here touches React or the store, so it can be tested directly
 * (see calendarConflicts.test.ts, run with `bun test`).
 */

import type { CalendarEvent, Course, SearchSection } from '@/types';

/** Weekday code (as stored in ClassMeeting.days) to calendar column. Mirrors
 * DAYS_TO_START_COLUMN_INDEX in backend/hoagieplan/api/calendar/calendar_event_view.py. */
export const DAY_TO_COLUMN: Readonly<Record<string, number>> = {
	M: 1,
	T: 2,
	W: 3,
	Th: 4,
	F: 5,
};

/** First hour drawn on the grid, and the rows above it (the day labels). */
export const GRID_START_HOUR = 8;
export const GRID_HEADER_ROWS = 2;
/** One grid row is 10 minutes. */
export const GRID_MINUTES_PER_ROW = 10;

/** One meeting of one section on one weekday, in minutes since midnight. */
export type Meeting = {
	/** Unique id. For calendar events this is the event key. */
	id: string;
	courseGuid: string;
	/** Human label such as "COS 217 L01". */
	label: string;
	/** Section code such as "L01". */
	sectionCode: string;
	/** Calendar column, 1 (Monday) to 5 (Friday). */
	day: number;
	start: number;
	end: number;
};

/**
 * Parses "HH:MM", "HH:MM:SS" (24-hour, from the API) or "H:MM AM" (12-hour, as
 * stored on CalendarEvent) into minutes since midnight. Returns null if unparseable.
 */
export function timeToMinutes(time: string | null | undefined): number | null {
	if (!time) {
		return null;
	}
	const match = /^\s*(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm])?\s*$/.exec(time);
	if (!match) {
		return null;
	}
	let hour = Number(match[1]);
	const minute = Number(match[2]);
	const period = match[3]?.toUpperCase();
	if (period === 'PM' && hour !== 12) {
		hour += 12;
	} else if (period === 'AM' && hour === 12) {
		hour = 0;
	}
	if (hour > 23 || minute > 59) {
		return null;
	}
	return hour * 60 + minute;
}

/** Formats minutes since midnight as "1:30 PM". */
export function formatMinutes12h(minutes: number): string {
	const hour24 = Math.floor(minutes / 60);
	const minute = minutes % 60;
	const period = hour24 >= 12 ? 'PM' : 'AM';
	const hour12 = hour24 % 12 || 12;
	return `${hour12}:${String(minute).padStart(2, '0')} ${period}`;
}

/** Grid row for a time. Same math the store has always used (10-minute rows, floored). */
export function minutesToGridRow(minutes: number): number {
	return Math.floor((minutes - GRID_START_HOUR * 60) / GRID_MINUTES_PER_ROW) + GRID_HEADER_ROWS;
}

/** Inverse of minutesToGridRow: the time at the top edge of a grid row. */
export function gridRowToMinutes(row: number): number {
	return (row - GRID_HEADER_ROWS) * GRID_MINUTES_PER_ROW + GRID_START_HOUR * 60;
}

/** "M,W" or "T, Th" to calendar columns. Weekend and unknown codes are skipped. */
export function parseDays(days: string | null | undefined): number[] {
	if (!days) {
		return [];
	}
	const columns = days
		.split(',')
		.map((day) => DAY_TO_COLUMN[day.trim()])
		.filter((column): column is number => column !== undefined);
	return Array.from(new Set(columns));
}

/**
 * Two meetings overlap when they are on the same day and their time ranges
 * intersect. Ranges are half-open, so a class ending at 10:50 and one starting
 * at 10:50 do not overlap.
 */
export function meetingsOverlap(
	a: Pick<Meeting, 'day' | 'start' | 'end'>,
	b: Pick<Meeting, 'day' | 'start' | 'end'>
): boolean {
	return a.day === b.day && a.start < b.end && b.start < a.end;
}

/**
 * A calendar event is committed when it is shown and is not an unpicked
 * alternative. Same rule the .ics export uses (CalendarSearch.tsx).
 *
 * Pass `singleOptionCategories` (from categoryChoiceState) to also count a
 * section that is the only option in its category: the backend marks such a
 * section needsChoice when the course has other section types, but there is
 * nothing to choose between.
 */
export function isCommittedEvent(
	event: Pick<CalendarEvent, 'isActive' | 'needsChoice' | 'isChosen'> & Partial<ChoiceEvent>,
	singleOptionCategories?: Set<string>
) {
	if (!event.isActive) {
		return false;
	}
	if (!event.needsChoice || event.isChosen) {
		return true;
	}
	return (
		singleOptionCategories !== undefined &&
		event.course !== undefined &&
		event.section !== undefined &&
		singleOptionCategories.has(categoryKey(event as ChoiceEvent)) &&
		hasScheduledMeeting(event as ChoiceEvent)
	);
}

/** The fields needed to reason about section choices. */
export type ChoiceEvent = Pick<CalendarEvent, 'isActive' | 'needsChoice' | 'isChosen'> & {
	course: Pick<Course, 'guid'>;
	section: {
		id: number;
		class_type?: string | null;
		// When present, an option counts only if some meeting has days (it can be drawn)
		class_meetings?: readonly { days?: string | null }[] | null;
	};
};

// An option with no scheduled meeting is never drawn, so it cannot be picked on the grid;
// it must not keep a category "unresolved". Events without meeting data count as scheduled.
function hasScheduledMeeting(event: ChoiceEvent): boolean {
	const meetings = event.section.class_meetings;
	if (!meetings) {
		return true;
	}
	return meetings.some((meeting) => !!meeting.days && meeting.days.trim() !== '');
}

/** A section category is one course's sections of one class type (its precepts, its labs, ...). */
export function categoryKey(event: ChoiceEvent): string {
	return `${event.course.guid}|${event.section.class_type ?? ''}`;
}

export type CategoryChoiceState = {
	/** Categories where the student still has to pick: several options and none chosen. */
	unresolved: Set<string>;
	/** Categories with at most one option, so nothing to choose. */
	singleOption: Set<string>;
};

/** Works out, per section category, whether a choice is still pending. */
export function categoryChoiceState(events: readonly ChoiceEvent[]): CategoryChoiceState {
	const categories = new Map<string, { options: Set<number>; chosen: boolean }>();
	for (const event of events) {
		if (!event.needsChoice) {
			continue;
		}
		const key = categoryKey(event);
		const entry = categories.get(key) ?? { options: new Set<number>(), chosen: false };
		if (event.isActive && (event.isChosen || hasScheduledMeeting(event))) {
			entry.options.add(event.section.id);
			entry.chosen ||= event.isChosen;
		}
		categories.set(key, entry);
	}
	const unresolved = new Set<string>();
	const singleOption = new Set<string>();
	for (const [key, entry] of categories) {
		if (entry.options.size <= 1) {
			singleOption.add(key);
		} else if (!entry.chosen) {
			unresolved.add(key);
		}
	}
	return { unresolved, singleOption };
}

/** Courses with at least one category that still needs a section picked. */
export function unresolvedCourseGuids(events: readonly ChoiceEvent[]): Set<string> {
	const guids = new Set<string>();
	for (const key of categoryChoiceState(events).unresolved) {
		guids.add(key.slice(0, key.lastIndexOf('|')));
	}
	return guids;
}

/**
 * True when every section category of the course has a choice, or only one
 * option. Pass all of one course's events (hidden ones included).
 */
export function isCourseResolved(courseEvents: readonly ChoiceEvent[]): boolean {
	return categoryChoiceState(courseEvents).unresolved.size === 0;
}

/**
 * Keys of the visible blocks drawn striped ("not picked yet"), decided per SECTION TYPE:
 * every option of a type (lecture, precept, lab, ...) that has more than one option and
 * none picked. A picked section, or the only option of its type, is solid, even while
 * another type of the same course is still striped. A course with every type picked has
 * no striped block at all.
 */
export function stripedEventKeys(events: readonly (ChoiceEvent & { key: string })[]): Set<string> {
	const { singleOption } = categoryChoiceState(events);
	const striped = new Set<string>();
	for (const event of events) {
		if (!event.isActive || !hasScheduledMeeting(event)) {
			continue;
		}
		// Decided per section type: an option of a type still to pick is striped; a picked
		// section or the only option of its type is solid, whatever the course's other types
		if (!isCommittedEvent(event, singleOption)) {
			striped.add(event.key);
		}
	}
	return striped;
}

/** Section types in a sensible order for summaries: lecture first, then the rest. */
const TYPE_ORDER = ['Lecture', 'Seminar', 'Class', 'Studio', 'Precept', 'Lab', 'Drill'];
const typeRank = (type: string) => {
	const index = TYPE_ORDER.indexOf(type);
	return index === -1 ? TYPE_ORDER.length : index;
};

type SectionEvent = ChoiceEvent & {
	section: ChoiceEvent['section'] & { class_section: string };
};

/**
 * The sections a course is taking, one token per section type, e.g. ["L01", "P05"], with
 * "P?" for a type still to pick (its first letter + "?"). Uses the same confirmed rule as
 * the grid, conflicts and export. Pass all of one course's events.
 */
export function courseSectionSummary(courseEvents: readonly SectionEvent[]): string[] {
	const { singleOption, unresolved } = categoryChoiceState(courseEvents);
	const byType = new Map<string, { chosen: Set<string>; pending: boolean }>();
	for (const event of courseEvents) {
		const type = event.section.class_type ?? '';
		const entry = byType.get(type) ?? { chosen: new Set<string>(), pending: false };
		if (unresolved.has(categoryKey(event))) {
			entry.pending = true;
		} else if (isCommittedEvent(event, singleOption)) {
			entry.chosen.add(event.section.class_section);
		}
		byType.set(type, entry);
	}
	return Array.from(byType)
		.sort(([a], [b]) => typeRank(a) - typeRank(b) || (a < b ? -1 : 1))
		.flatMap(([type, entry]) => {
			if (entry.pending) {
				return [`${(type || '?').charAt(0).toUpperCase()}?`];
			}
			return Array.from(entry.chosen).sort();
		});
}

const DAY_ABBREVIATIONS = ['', 'M', 'T', 'W', 'Th', 'F'];

/** "3:30 PM" + "4:20 PM" -> "3:30–4:20 PM"; "11:00 AM" + "12:20 PM" -> "11:00 AM–12:20 PM". */
export function formatTimeRange(start: string, end: string): string {
	const [startTime, startPeriod] = start.trim().split(/\s+/);
	const [endTime, endPeriod] = end.trim().split(/\s+/);
	if (startPeriod && startPeriod === endPeriod) {
		return `${startTime}–${endTime} ${endPeriod}`;
	}
	return `${start.trim()}–${end.trim()}`;
}

/**
 * The hover/focus label of a block: always the details of THAT block, readable
 * however compressed the block is, e.g. "COS 126 P05 · Th 3:30–4:20 PM · Friend 101 ·
 * option, click to choose". The state is a short suffix: "Selected" for the chosen section
 * of a type with options, "option, click to choose" for an unpicked one (nothing for a
 * section that is the only option). When another section of the same type is the chosen
 * one, a second line says which: "Selected: COS 126 P03".
 */
export function blockDetailLabel(
	event: SectionEvent & Pick<CalendarEvent, 'startTime' | 'endTime' | 'startColumnIndex'>,
	courseEvents: readonly (SectionEvent & Pick<CalendarEvent, 'startColumnIndex'>)[],
	code: string,
	room = ''
): string[] {
	const sameSection = courseEvents.filter((other) => other.section.id === event.section.id);
	const days = Array.from(new Set([event, ...sameSection].map((other) => other.startColumnIndex)))
		.sort((a, b) => a - b)
		.map((column) => DAY_ABBREVIATIONS[column] ?? '')
		.filter(Boolean)
		.join(', ');
	const when = `${days} ${formatTimeRange(event.startTime, event.endTime)}`.trim();

	let state = '';
	let chosenLine: string | null = null;
	if (event.needsChoice) {
		state = event.isChosen ? 'Selected' : 'option, click to choose';
		if (!event.isChosen) {
			const { singleOption } = categoryChoiceState(courseEvents);
			const chosen = courseEvents.find(
				(other) =>
					other.section.id !== event.section.id &&
					(other.section.class_type ?? '') === (event.section.class_type ?? '') &&
					isCommittedEvent(other, singleOption)
			);
			if (chosen) {
				chosenLine = `Selected: ${code} ${chosen.section.class_section}`;
			}
		}
	}

	const primary = [`${code} ${event.section.class_section}`, when, room, state]
		.filter(Boolean)
		.join(' · ');
	return chosenLine ? [primary, chosenLine] : [primary];
}

export function sectionLabel(
	course: Pick<Course, 'department_code' | 'catalog_number'>,
	sectionCode: string
): string {
	return `${course.department_code} ${course.catalog_number} ${sectionCode}`.trim();
}

/** Converts a stored calendar event to a Meeting, or null if its time or day is unusable. */
export function eventToMeeting(event: CalendarEvent): Meeting | null {
	const start = timeToMinutes(event.startTime);
	const end = timeToMinutes(event.endTime);
	if (start === null || end === null || end <= start || !event.startColumnIndex) {
		return null;
	}
	return {
		id: event.key,
		courseGuid: event.course.guid,
		label: sectionLabel(event.course, event.section.class_section),
		sectionCode: event.section.class_section,
		day: event.startColumnIndex,
		start,
		end,
	};
}

/** Meetings for the committed events in a list (see isCommittedEvent). */
export function committedMeetings(events: CalendarEvent[]): Meeting[] {
	const { singleOption } = categoryChoiceState(events);
	return events
		.filter((event) => isCommittedEvent(event, singleOption))
		.map(eventToMeeting)
		.filter((meeting): meeting is Meeting => meeting !== null);
}

/**
 * For each meeting, the meetings of *other* courses it overlaps. A course's own
 * meetings never conflict with each other, so its alternative sections are safe
 * to pass in as long as callers only pass the ones they care about.
 */
export function findConflicts(meetings: Meeting[]): Map<string, Meeting[]> {
	const conflicts = new Map<string, Meeting[]>();
	const sorted = [...meetings].sort((a, b) => a.day - b.day || a.start - b.start);
	for (let i = 0; i < sorted.length; i++) {
		const a = sorted[i];
		for (let j = i + 1; j < sorted.length; j++) {
			const b = sorted[j];
			if (b.day !== a.day || b.start >= a.end) {
				break;
			}
			if (a.courseGuid === b.courseGuid || !meetingsOverlap(a, b)) {
				continue;
			}
			conflicts.set(a.id, [...(conflicts.get(a.id) ?? []), b]);
			conflicts.set(b.id, [...(conflicts.get(b.id) ?? []), a]);
		}
	}
	return conflicts;
}

/** Conflicts between the committed events of a calendar, keyed by event key. */
export function findEventConflicts(events: CalendarEvent[]): Map<string, Meeting[]> {
	return findConflicts(committedMeetings(events));
}

/** Unique labels, in order of first appearance. */
export function uniqueLabels(meetings: Pick<Meeting, 'label'>[]): string[] {
	return Array.from(new Set(meetings.map((meeting) => meeting.label)));
}

/** "Conflicts with COS 217 L01", "… and ECO 100 L01", "… and 2 more". */
export function describeConflicts(labels: string[], max = 2, lead = 'Conflicts with'): string {
	if (labels.length === 0) {
		return '';
	}
	const shown = labels.slice(0, max);
	const rest = labels.length - shown.length;
	if (rest > 0) {
		return `${lead} ${shown.join(', ')} and ${rest} more`;
	}
	if (shown.length === 2) {
		return `${lead} ${shown[0]} and ${shown[1]}`;
	}
	return `${lead} ${shown[0]}`;
}

/** Meetings for every section of a search result, one per weekday, de-duplicated. */
export function searchCourseMeetings(
	course: Pick<Course, 'guid' | 'department_code' | 'catalog_number'> & {
		sections?: SearchSection[];
	}
): Meeting[] {
	const meetings: Meeting[] = [];
	const seen = new Set<string>();
	for (const section of course.sections ?? []) {
		for (const classMeeting of section.class_meetings ?? []) {
			const start = timeToMinutes(classMeeting.start_time);
			const end = timeToMinutes(classMeeting.end_time);
			if (start === null || end === null || end <= start) {
				continue;
			}
			for (const day of parseDays(classMeeting.days)) {
				const id = `preview: ${course.guid}, section: ${section.class_section}, column: ${day}, start: ${start}`;
				if (seen.has(id)) {
					continue;
				}
				seen.add(id);
				meetings.push({
					id,
					courseGuid: course.guid,
					label: sectionLabel(course, section.class_section),
					sectionCode: section.class_section,
					day,
					start,
					end,
				});
			}
		}
	}
	return meetings;
}

export type CourseFitStatus = 'unknown' | 'fits' | 'partial' | 'conflicts';

export type CourseFit = {
	/**
	 * unknown: no section data. fits: nothing overlaps. partial: some sections
	 * overlap but every class type still has a section that fits. conflicts: at
	 * least one class type (e.g. the only lecture) has no section that fits.
	 */
	status: CourseFitStatus;
	/** Committed meetings (labels) that some section of the course overlaps. */
	conflictsWith: string[];
	/** Class types where every section overlaps something, e.g. ["Lecture"]. */
	blockedTypes: string[];
	/** For partial fits: the sections that fit in types that also have clashing ones. */
	fittingSections: string[];
};

/**
 * Checks a search result against the committed schedule before it is added.
 * A course fits if, for each class type (Lecture, Precept, ...), at least one
 * of its sections has no overlap. Sections with no scheduled meetings fit.
 */
export function evaluateCourseFit(
	course: Pick<Course, 'guid' | 'department_code' | 'catalog_number'> & {
		sections?: SearchSection[];
	},
	committed: Meeting[]
): CourseFit {
	const sections = course.sections;
	if (!sections || sections.length === 0) {
		return { status: 'unknown', conflictsWith: [], blockedTypes: [], fittingSections: [] };
	}

	const others = committed.filter((meeting) => meeting.courseGuid !== course.guid);
	const meetings = searchCourseMeetings(course);
	const conflictsWith: Meeting[] = [];
	const byType = new Map<string, { fits: string[]; clashes: string[] }>();

	for (const section of sections) {
		const sectionMeetings = meetings.filter((m) => m.sectionCode === section.class_section);
		const clashes = others.filter((other) =>
			sectionMeetings.some((meeting) => meetingsOverlap(meeting, other))
		);
		conflictsWith.push(...clashes);
		const type = section.class_type || 'Other';
		const entry = byType.get(type) ?? { fits: [], clashes: [] };
		if (clashes.length > 0) {
			entry.clashes.push(section.class_section);
		} else {
			entry.fits.push(section.class_section);
		}
		byType.set(type, entry);
	}

	const blockedTypes: string[] = [];
	const fittingSections: string[] = [];
	let anyClash = false;
	for (const [type, entry] of byType) {
		if (entry.clashes.length === 0) {
			continue;
		}
		anyClash = true;
		if (entry.fits.length === 0) {
			blockedTypes.push(type);
		} else {
			fittingSections.push(...Array.from(new Set(entry.fits)));
		}
	}

	let status: CourseFitStatus = 'fits';
	if (blockedTypes.length > 0) {
		status = 'conflicts';
	} else if (anyClash) {
		status = 'partial';
	}
	return { status, conflictsWith: uniqueLabels(conflictsWith), blockedTypes, fittingSections };
}

/** An item to lay out in one day column, in grid rows (end exclusive). */
export type LayoutItem = {
	key: string;
	day: number;
	startRow: number;
	endRow: number;
	/**
	 * Stable tie-break for blocks that start together, e.g. "COS 217 L01". Lane
	 * order comes from the blocks themselves, never from the order they were added.
	 */
	sortKey?: string;
	/** Lower priorities get lanes first (ghost previews use 1, after the calendar's blocks). */
	priority?: number;
};

export type LayoutSlot = { width: number; offsetLeft: number };

/**
 * Side-by-side layout for overlapping blocks, like TigerJunction.
 *
 * Blocks that overlap, directly or through a chain (A overlaps B, B overlaps C),
 * form one cluster. Each block goes in the first lane that is free at its start,
 * and every lane in a cluster has the same width, so overlapping classes share
 * the slot symmetrically and no block looks "first". Lanes are assigned in a
 * fixed order (priority, then start time, sort key, longer first, key), so the result
 * does not depend on the order the input lists the blocks in.
 */
export function layoutColumns(items: LayoutItem[]): Map<string, LayoutSlot> {
	const result = new Map<string, LayoutSlot>();
	const byDay = new Map<number, LayoutItem[]>();
	for (const item of items) {
		if (item.endRow <= item.startRow) {
			continue;
		}
		byDay.set(item.day, [...(byDay.get(item.day) ?? []), item]);
	}

	for (const dayItems of byDay.values()) {
		dayItems.sort(compareLayoutItems);

		let cluster: LayoutItem[] = [];
		let clusterEnd = -Infinity;
		const flush = () => {
			if (cluster.length > 0) {
				layoutCluster(cluster, result);
			}
			cluster = [];
			clusterEnd = -Infinity;
		};
		for (const item of dayItems) {
			if (item.startRow >= clusterEnd) {
				flush();
			}
			cluster.push(item);
			clusterEnd = Math.max(clusterEnd, item.endRow);
		}
		flush();
	}
	return result;
}

function compareStrings(a: string, b: string): number {
	if (a < b) {
		return -1;
	}
	return a > b ? 1 : 0;
}

function compareLayoutItems(a: LayoutItem, b: LayoutItem): number {
	return (
		a.startRow - b.startRow ||
		(a.priority ?? 0) - (b.priority ?? 0) ||
		compareStrings(a.sortKey ?? '', b.sortKey ?? '') ||
		b.endRow - a.endRow ||
		compareStrings(a.key, b.key)
	);
}

function layoutCluster(cluster: LayoutItem[], result: Map<string, LayoutSlot>) {
	// Lower priorities first (the calendar's own blocks before ghost previews), each in the
	// order of compareLayoutItems. So a block's lane is the same with or without a preview:
	// a preview can only add lanes to the right, making real blocks narrower, never
	// moving them to another lane.
	const ordered = [...cluster].sort(
		(a, b) => (a.priority ?? 0) - (b.priority ?? 0) || compareLayoutItems(a, b)
	);
	const lanes: LayoutItem[][] = [];
	const laneOf = new Map<string, number>();
	for (const item of ordered) {
		let lane = lanes.findIndex((laneItems) =>
			laneItems.every((other) => other.endRow <= item.startRow || item.endRow <= other.startRow)
		);
		if (lane === -1) {
			lane = lanes.length;
			lanes.push([]);
		}
		lanes[lane].push(item);
		laneOf.set(item.key, lane);
	}

	const laneCount = lanes.length;
	for (const item of cluster) {
		const lane = laneOf.get(item.key) ?? 0;
		result.set(item.key, { width: 1 / laneCount, offsetLeft: lane / laneCount });
	}
}

/**
 * Keys of the real blocks that share their time slot with another real block (lane width
 * under 1). Hover ghosts are left out on purpose: a ghost squeezes the lanes while it
 * shows, but must not turn on the chosen-section mark or the slot label.
 */
export function sharedSlotKeys(realBlocks: LayoutItem[]): Set<string> {
	const shared = new Set<string>();
	for (const [key, slot] of layoutColumns(realBlocks)) {
		if (slot.width < 1) {
			shared.add(key);
		}
	}
	return shared;
}

/**
 * Screen-reader text for a search card's fit ("+" button description). Course codes keep
 * their casing: "Some sections conflict with COS 226 L01. Fits with P02."
 */
export function describeCourseFit(
	fit: Pick<CourseFit, 'status' | 'conflictsWith' | 'fittingSections'> | null
): string {
	if (fit?.status === 'conflicts') {
		return describeConflicts(fit.conflictsWith, fit.conflictsWith.length);
	}
	if (fit?.status === 'partial') {
		const conflicts = describeConflicts(
			fit.conflictsWith,
			fit.conflictsWith.length,
			'Some sections conflict with'
		);
		return `${conflicts}. Fits with ${fit.fittingSections.join(', ')}.`;
	}
	return '';
}
