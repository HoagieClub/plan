// Pure helpers for the weekly calendar: time parsing, grid rows, schedule conflicts,
// pre-add "does this course fit" checks, and side-by-side layout (no React, no store).

import type { CalendarEvent, Course, SearchSection } from '@/types';

/** Weekday code (ClassMeeting.days) to calendar column, as in the backend's calendar_event_view.py. */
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

/** One meeting of one section on one weekday (column 1-5), in minutes since midnight. */
export type Meeting = {
	id: string; // the event key for calendar events
	courseGuid: string;
	label: string; // "COS 217 L01"
	sectionCode: string; // "L01"
	day: number;
	start: number;
	end: number;
};

/** "HH:MM", "HH:MM:SS" (API) or "H:MM AM" (CalendarEvent) to minutes since midnight; null if unparseable. */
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

/** Grid row for a time (10-minute rows, floored, as the store does). */
export function minutesToGridRow(minutes: number): number {
	return Math.floor((minutes - GRID_START_HOUR * 60) / GRID_MINUTES_PER_ROW) + GRID_HEADER_ROWS;
}

/** Last hour line drawn on the grid (the grid runs from GRID_START_HOUR to 11 PM). */
export const GRID_END_HOUR = 23;

/**
 * A row kept on the drawn grid: a class starting before 8 AM starts at the top (instead of a
 * negative row, which filled the whole day column) and one running past 11 PM ends at the
 * bottom line (instead of running off the grid).
 */
export function clampGridRow(row: number): number {
	return Math.min(Math.max(row, GRID_HEADER_ROWS), minutesToGridRow(GRID_END_HOUR * 60));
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

/** Same day and intersecting times; half-open, so 10:00-10:50 and 10:50-11:40 don't overlap. */
export function meetingsOverlap(
	a: Pick<Meeting, 'day' | 'start' | 'end'>,
	b: Pick<Meeting, 'day' | 'start' | 'end'>
): boolean {
	return a.day === b.day && a.start < b.end && b.start < a.end;
}

/**
 * Committed: shown and not an unpicked alternative (the rule of the grid, conflicts and the
 * .ics export). With `singleOptionCategories` (categoryChoiceState), the only option of its
 * category counts too: the backend may mark it needsChoice, but there is nothing to choose.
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
		isRealOption(event as ChoiceEvent)
	);
}

/** The fields needed to reason about section choices. */
export type ChoiceEvent = Pick<CalendarEvent, 'isActive' | 'needsChoice' | 'isChosen'> & {
	course: Pick<Course, 'guid'>;
	section: {
		id: number;
		class_type?: string | null;
		status?: string | null;
		// When present, an option counts only if some meeting has days (it can be drawn)
		class_meetings?: readonly { days?: string | null }[] | null;
	};
};

// An option with no scheduled meeting can't be picked on the grid, so it never keeps a
// category unresolved. Events without meeting data count as scheduled.
function hasScheduledMeeting(event: ChoiceEvent): boolean {
	const meetings = event.section.class_meetings;
	if (!meetings) {
		return true;
	}
	return meetings.some((meeting) => !!meeting.days && meeting.days.trim() !== '');
}

// Registrar statuses of a section that will not meet ("X" is the registrar's cancelled code)
const CANCELLED_STATUS = /^(x|cancel)/i;

/** Whether a section is cancelled (it is no option and is not drawn). */
export function isCancelledSection(section: { status?: string | null }): boolean {
	return CANCELLED_STATUS.test(section.status?.trim() ?? '');
}

// An option the student could attend: not cancelled, with a scheduled meeting
function isRealOption(event: ChoiceEvent): boolean {
	return !isCancelledSection(event.section) && hasScheduledMeeting(event);
}

/**
 * The section types (categoryKey) that have a choice: two or more distinct sections that are
 * real options, counted over all of the type's sections, active or not (so a type stays a
 * choice after a pick hides its other options). Any other type is fixed: nothing to pick.
 */
export function typesWithChoice(events: readonly ChoiceEvent[]): Set<string> {
	const options = new Map<string, Set<number>>();
	for (const event of events) {
		if (!isRealOption(event)) {
			continue;
		}
		const key = categoryKey(event);
		const ids = options.get(key) ?? new Set<number>();
		ids.add(event.section.id);
		options.set(key, ids);
	}
	return new Set(Array.from(options).flatMap(([key, ids]) => (ids.size >= 2 ? [key] : [])));
}

/** A section category is one course's sections of one class type (its precepts, its labs, ...). */
export function categoryKey(event: ChoiceEvent): string {
	return `${event.course.guid}|${event.section.class_type ?? ''}`;
}

export type CategoryChoiceState = {
	unresolved: Set<string>; // a choice (typesWithChoice), none chosen
	singleOption: Set<string>; // marked needsChoice, but no choice: at most one real option
};

/** Works out, per section category, whether a choice is still pending. */
export function categoryChoiceState(events: readonly ChoiceEvent[]): CategoryChoiceState {
	const withChoice = typesWithChoice(events);
	const marked = new Set<string>();
	const chosen = new Set<string>();
	for (const event of events) {
		if (!event.needsChoice) {
			continue;
		}
		const key = categoryKey(event);
		marked.add(key);
		if (event.isActive && event.isChosen) {
			chosen.add(key);
		}
	}
	const unresolved = new Set<string>();
	const singleOption = new Set<string>();
	for (const key of marked) {
		if (!withChoice.has(key)) {
			singleOption.add(key);
		} else if (!chosen.has(key)) {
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
 * Keys of the visible blocks drawn striped ("not picked yet"), decided per section type:
 * every option of a type with several options and none picked. A picked section, or the
 * only option of its type, is solid, whatever the course's other types.
 */
export function stripedEventKeys(events: readonly (ChoiceEvent & { key: string })[]): Set<string> {
	const { singleOption } = categoryChoiceState(events);
	const striped = new Set<string>();
	for (const event of events) {
		if (!event.isActive || !hasScheduledMeeting(event)) {
			continue;
		}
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
 * One token per section type for one course's events, e.g. ["L01", "P05"]; "P?" while still to
 * pick. A TBA-only or cancelled section is left out when its type has a section that meets
 * (decision Q4-A); a type with no such section still shows its own.
 */
export function courseSectionSummary(courseEvents: readonly SectionEvent[]): string[] {
	const { singleOption, unresolved } = categoryChoiceState(courseEvents);
	const typesThatMeet = new Set(courseEvents.filter(isRealOption).map(categoryKey));
	const byType = new Map<string, { chosen: Set<string>; pending: boolean; letter: string }>();
	for (const event of courseEvents) {
		if (!isRealOption(event) && typesThatMeet.has(categoryKey(event))) {
			continue;
		}
		const type = event.section.class_type ?? '';
		// The letter the section codes use (labs are B01, not L01)
		const letter = event.section.class_section?.charAt(0).toUpperCase() || type.charAt(0) || '?';
		const entry = byType.get(type) ?? { chosen: new Set<string>(), pending: false, letter };
		if (unresolved.has(categoryKey(event))) {
			entry.pending = true;
		} else if (isCommittedEvent(event, singleOption)) {
			entry.chosen.add(event.section.class_section);
		}
		byType.set(type, entry);
	}
	return Array.from(byType)
		.sort(([a], [b]) => typeRank(a) - typeRank(b) || (a < b ? -1 : 1))
		.flatMap(([, entry]) => {
			if (entry.pending) {
				return [`${entry.letter.toUpperCase()}?`];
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

// Placeholders in the registrar data that are not a place: "Canceled" (building) and "TBD" (room)
const NOT_A_PLACE = new Set(['canceled', 'cancelled', 'tbd', 'tba']);
const isPlace = (part: string | null | undefined): part is string =>
	Boolean(part) && !NOT_A_PLACE.has(String(part).trim().toLowerCase());

/** Where a section meets ("Friend Center 101"), from its first meeting with a real place; '' if none. */
export function meetingRoom(event: Pick<CalendarEvent, 'section'>): string {
	const meetings = event.section.class_meetings ?? [];
	const meeting = meetings.find((m) => isPlace(m.building_name) || isPlace(m.room));
	return meeting ? [meeting.building_name, meeting.room].filter(isPlace).join(' ') : '';
}

/**
 * The hover/focus label of a block, e.g. "COS 126 P05 · Th 3:30–4:20 PM · Friend 101 ·
 * option, click to choose" ("Selected" for the chosen section, nothing for an only option),
 * plus "Selected: COS 126 P03" on a second line when another section of its type is chosen.
 */
export function blockDetailLabel(
	event: SectionEvent & Pick<CalendarEvent, 'startTime' | 'endTime' | 'startColumnIndex'>,
	courseEvents: readonly (SectionEvent &
		Pick<CalendarEvent, 'startColumnIndex'> &
		Partial<Pick<CalendarEvent, 'startTime' | 'endTime'>>)[],
	code: string,
	room = ''
): string[] {
	// The days this section meets at this block's time (a section can meet at different times
	// on different days; each block lists only its own)
	const sameSection = courseEvents.filter(
		(other) =>
			other.section.id === event.section.id &&
			(other.startTime === undefined || other.startTime === event.startTime) &&
			(other.endTime === undefined || other.endTime === event.endTime)
	);
	const days = Array.from(new Set([event, ...sameSection].map((other) => other.startColumnIndex)))
		.sort((a, b) => a - b)
		.map((column) => DAY_ABBREVIATIONS[column] ?? '')
		.filter(Boolean)
		.join(', ');
	const when = `${days} ${formatTimeRange(event.startTime, event.endTime)}`.trim();

	let state = '';
	let chosenLine: string | null = null;
	const { singleOption } = categoryChoiceState(courseEvents);
	// A type with no choice is drawn solid and already committed: no "click to choose" and no
	// "Selected" for it, even if an old click left it chosen
	const onlyOption = singleOption.has(categoryKey(event));
	if (event.needsChoice && !onlyOption) {
		state = event.isChosen ? 'Selected' : 'option, click to choose';
		if (!event.isChosen) {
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

/**
 * Meetings for the committed events in a list (see isCommittedEvent). A cancelled section's
 * row (stored before the backend stopped saving them) never takes time, as on the server.
 */
export function committedMeetings(events: CalendarEvent[]): Meeting[] {
	const { singleOption } = categoryChoiceState(events);
	return events
		.filter((event) => isCommittedEvent(event, singleOption) && !isCancelledSection(event.section))
		.map(eventToMeeting)
		.filter((meeting): meeting is Meeting => meeting !== null);
}

/** For each meeting, the meetings of other courses it overlaps (never the course's own). */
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

export type CourseFitStatus = 'unknown' | 'tba' | 'fits' | 'partial' | 'conflicts';

export type CourseFit = {
	// unknown: no section data. tba: sections, but none has a meeting time yet (nothing to
	// check). partial: some sections clash but every class type still has one that fits.
	// conflicts: some class type (e.g. the only lecture) has none that fits.
	status: CourseFitStatus;
	conflictsWith: string[]; // labels of the committed meetings that some section overlaps
	blockedTypes: string[]; // class types where every section clashes
	fittingSections: string[]; // partial: the sections that fit in types with clashes
	// partial: those sections by class type ("Precept": ["P02", "P04"])
	fittingByType?: { type: string; sections: string[] }[];
	// conflicts: labels of the committed meetings that the blocked types' sections overlap
	blockedBy?: string[];
};

/** A search result against the committed schedule, per class type (unscheduled sections fit). */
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
	if (meetings.length === 0) {
		return { status: 'tba', conflictsWith: [], blockedTypes: [], fittingSections: [] };
	}
	const conflictsWith: Meeting[] = [];
	const byType = new Map<string, { fits: string[]; clashes: string[]; clashWith: Meeting[] }>();

	for (const section of sections) {
		// A cancelled section will not meet, so it neither fits nor clashes
		if (isCancelledSection(section)) {
			continue;
		}
		const sectionMeetings = meetings.filter((m) => m.sectionCode === section.class_section);
		const clashes = others.filter((other) =>
			sectionMeetings.some((meeting) => meetingsOverlap(meeting, other))
		);
		conflictsWith.push(...clashes);
		const type = section.class_type || 'Other';
		const entry = byType.get(type) ?? { fits: [], clashes: [], clashWith: [] };
		if (clashes.length > 0) {
			entry.clashes.push(section.class_section);
			entry.clashWith.push(...clashes);
		} else {
			entry.fits.push(section.class_section);
		}
		byType.set(type, entry);
	}

	const blockedTypes: string[] = [];
	const blockedBy: Meeting[] = [];
	const fittingSections: string[] = [];
	const fittingByType: { type: string; sections: string[] }[] = [];
	let anyClash = false;
	for (const [type, entry] of byType) {
		if (entry.clashes.length === 0) {
			continue;
		}
		anyClash = true;
		if (entry.fits.length === 0) {
			blockedTypes.push(type);
			blockedBy.push(...entry.clashWith);
		} else {
			const fits = Array.from(new Set(entry.fits));
			fittingSections.push(...fits);
			fittingByType.push({ type, sections: fits });
		}
	}

	let status: CourseFitStatus = 'fits';
	if (blockedTypes.length > 0) {
		status = 'conflicts';
	} else if (anyClash) {
		status = 'partial';
	}
	return {
		status,
		conflictsWith: uniqueLabels(conflictsWith),
		blockedTypes,
		fittingSections,
		fittingByType,
		blockedBy: uniqueLabels(blockedBy),
	};
}

/** "P02", "P02 or P04", "P01, P02 or P04" */
function orList(items: string[]): string {
	if (items.length <= 1) {
		return items[0] ?? '';
	}
	return `${items.slice(0, -1).join(', ')} or ${items[items.length - 1]}`;
}

export type FitNoteKind = 'fits' | 'partial' | 'tba' | 'clash';

/**
 * The short line a search card shows while "Fits my week" is on: "Fits", "Fits with precept
 * P02 or P04", "Time TBA, can't check" or "Clashes with ORF 245 L01".
 */
export function fitNote(fit: CourseFit): { kind: FitNoteKind; text: string } {
	if (fit.status === 'conflicts') {
		const labels = fit.blockedBy?.length ? fit.blockedBy : fit.conflictsWith;
		return { kind: 'clash', text: describeConflicts(labels, 2, 'Clashes with') };
	}
	if (fit.status === 'partial') {
		const byType = fit.fittingByType?.length
			? fit.fittingByType
			: [{ type: 'Other', sections: fit.fittingSections }];
		const parts = byType.map(({ type, sections }) => {
			const name = type === 'Other' ? 'section' : type.toLowerCase();
			return `${name} ${orList(sections)}`;
		});
		return { kind: 'partial', text: `Fits with ${parts.join(' and ')}` };
	}
	if (fit.status === 'tba' || fit.status === 'unknown') {
		return { kind: 'tba', text: "Time TBA, can't check" };
	}
	return { kind: 'fits', text: 'Fits' };
}

/** An item to lay out in one day column, in grid rows (end exclusive). */
export type LayoutItem = {
	key: string;
	day: number;
	startRow: number;
	endRow: number;
	sortKey?: string; // tie-break for blocks that start together, e.g. "COS 217 L01"
	priority?: number; // lower first (ghost previews use 1, after the calendar's blocks)
};

export type LayoutSlot = { width: number; offsetLeft: number };

/**
 * Side-by-side lanes for overlapping blocks, like TigerJunction. Blocks that overlap,
 * directly or through a chain, form a cluster whose lanes share the width equally. Lanes go
 * in a fixed order (priority, start, sort key, longer first, key), never by input order.
 */
export function layoutColumns(items: LayoutItem[]): Map<string, LayoutSlot> {
	const result = new Map<string, LayoutSlot>();
	forEachCluster(items, (cluster) => layoutCluster(cluster, result));
	return result;
}

/**
 * Each block's overlap group (the cluster that shares its slot's lanes): blocks with the same
 * value are drawn side by side. The grid gives every block of a group one text orientation.
 */
export function layoutClusterKeys(items: LayoutItem[]): Map<string, string> {
	const result = new Map<string, string>();
	forEachCluster(items, (cluster) => {
		const id = `${cluster[0].day}:${cluster[0].key}`;
		for (const item of cluster) {
			result.set(item.key, id);
		}
	});
	return result;
}

// Blocks that overlap, directly or through a chain, per day, in layout order
function forEachCluster(items: LayoutItem[], visit: (cluster: LayoutItem[]) => void) {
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
				visit(cluster);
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
	// The calendar's own blocks before ghost previews, so a preview only adds lanes to the
	// right and never moves a real block to another lane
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

/** Real blocks sharing their slot with another real block (ghosts left out on purpose). */
export function sharedSlotKeys(realBlocks: LayoutItem[]): Set<string> {
	const shared = new Set<string>();
	for (const [key, slot] of layoutColumns(realBlocks)) {
		if (slot.width < 1) {
			shared.add(key);
		}
	}
	return shared;
}

/** Screen-reader text for a search card's fit: "Some sections conflict with COS 226 L01. Fits with P02." */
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
