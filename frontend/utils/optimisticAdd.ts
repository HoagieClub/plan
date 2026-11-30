// Adding a course with "+" shows it at once (owner add-speed, ADD_COURSE_PERF #2). The events
// the server will create are predicted from the search result's own sections, drawn as pending,
// and swapped for the server's answer when the save returns (or taken away if it fails).
//
// The prediction follows the backend's ADD_ALL_CALENDAR_EVENTS_FOR_COURSE
// (calendar_event_view.py): one event per section that is not cancelled, meeting and weekday
// ("M,T,W,Th,F", anything else column 0), first one kept per (section, column), all active and
// unpicked, and a section type needs a choice when two or more of its sections are real options
// (not cancelled, with a scheduled meeting; types_with_choice). When the result lacks anything a
// calendar block shows (sections, status, room, a meeting time), there is no prediction: the
// caller falls back to waiting for the server.

import type { CalendarEvent } from '@/services/calendarService';
import type { CalendarEvent as OldCalendarEvent, Course } from '@/types';
import { isCancelledSection } from '@/utils/calendarConflicts';

const DAYS_TO_START_COLUMN_INDEX: Readonly<Record<string, number>> = {
	M: 1,
	T: 2,
	W: 3,
	Th: 4,
	F: 5,
};

// Search-only fields: a calendar event's course (CourseSerializer) has none of them
const SEARCH_ONLY_FIELDS = ['sections', 'rating', 'rating_term', 'terms'] as const;

type SearchMeeting = {
	days?: string | null;
	start_time?: string | null;
	end_time?: string | null;
	room?: string | null;
	building_name?: string | null;
};
type SearchSectionFull = {
	id: number;
	class_type: string;
	class_section: string;
	status?: string | null;
	class_meetings?: SearchMeeting[] | null;
};

function startColumns(days: string): number[] {
	return days.split(',').map((day) => DAYS_TO_START_COLUMN_INDEX[day.trim()] ?? 0);
}

/** The section types with a choice: two or more real options (backend types_with_choice). */
function typesWithChoice(sections: readonly SearchSectionFull[]): Set<string> {
	const options = new Map<string, Set<string>>();
	for (const section of sections) {
		if (isCancelledSection(section)) {
			continue;
		}
		if ((section.class_meetings ?? []).some((meeting) => (meeting.days ?? '').trim())) {
			const codes = options.get(section.class_type) ?? new Set<string>();
			codes.add(section.class_section);
			options.set(section.class_type, codes);
		}
	}
	return new Set([...options].filter(([, codes]) => codes.size >= 2).map(([type]) => type));
}

/** Whether a search result has everything a calendar block of it shows. */
function isComplete(sections: readonly SearchSectionFull[] | undefined): boolean {
	if (!sections || sections.length === 0) {
		return false;
	}
	return sections.every(
		(section) =>
			'status' in section &&
			Array.isArray(section.class_meetings) &&
			section.class_meetings.every(
				(meeting) =>
					typeof meeting.start_time === 'string' &&
					typeof meeting.end_time === 'string' &&
					typeof meeting.days === 'string' &&
					'room' in meeting &&
					'building_name' in meeting
			)
	);
}

/**
 * The events the server will create for this search result, in its answer's shape (id 0,
 * calendar 0: not saved yet), or null when the result lacks data for an exact prediction.
 */
export function predictAddedEvents(course: Course): CalendarEvent[] | null {
	const sections = course.sections as SearchSectionFull[] | undefined;
	if (!sections || !isComplete(sections)) {
		return null;
	}
	const eventCourse: Record<string, unknown> = { ...course };
	for (const field of SEARCH_ONLY_FIELDS) {
		delete eventCourse[field];
	}
	const choiceTypes = typesWithChoice(sections);
	const seen = new Set<string>();
	const events: CalendarEvent[] = [];
	// The server creates sections in id order, each section's meetings in id order (search
	// sends them so)
	for (const section of [...sections].sort((a, b) => a.id - b.id)) {
		// The server stores no row for a cancelled section (T488)
		if (isCancelledSection(section)) {
			continue;
		}
		const meetings = section.class_meetings ?? [];
		const eventSection = {
			id: section.id,
			class_type: section.class_type,
			class_section: section.class_section,
			status: section.status,
			class_meetings: meetings.map((meeting, index) => ({
				meeting_number: index + 1,
				start_time: meeting.start_time,
				end_time: meeting.end_time,
				room: meeting.room,
				days: meeting.days,
				building_name: meeting.building_name,
			})),
		};
		for (const meeting of meetings) {
			for (const column of startColumns(meeting.days ?? '')) {
				// One row per (section, column): the server keeps the first (unique_together)
				const id = `${section.id}:${column}`;
				if (seen.has(id)) {
					continue;
				}
				seen.add(id);
				events.push({
					id: 0,
					calendar: 0,
					course: eventCourse,
					section: eventSection,
					start_time: meeting.start_time as string,
					end_time: meeting.end_time as string,
					start_column_index: column,
					is_active: true,
					needs_choice: choiceTypes.has(section.class_type),
					is_chosen: false,
				});
			}
		}
	}
	return events.length > 0 ? events : null;
}

type TermEvents = Record<string, OldCalendarEvent>;

/** Pending events of one add (the course's events still waiting for the server). */
export function pendingEventsOf(termEvents: TermEvents, addId: number): OldCalendarEvent[] {
	return Object.values(termEvents).filter((event) => event.pendingAdd === addId);
}

/**
 * The term's events once the server answered an add. Optimistic: the add's pending events are
 * replaced by the server's, keeping a pick made while it was pending (that pick's own save is
 * queued behind the add, so the server ends up the same); if they are gone (removed meanwhile,
 * or a reload brought the course in), nothing changes. Not optimistic: the server's events are
 * merged in.
 */
export function reconcileAdd(
	termEvents: TermEvents,
	addId: number | null,
	serverEvents: readonly OldCalendarEvent[]
): TermEvents {
	if (addId === null) {
		const merged = { ...termEvents };
		for (const event of serverEvents) {
			merged[event.key] = event;
		}
		return merged;
	}
	const pending = pendingEventsOf(termEvents, addId);
	if (pending.length === 0) {
		return termEvents;
	}
	const guid = pending[0].course.guid;
	const next: TermEvents = {};
	for (const [key, event] of Object.entries(termEvents)) {
		if (event.course.guid !== guid) {
			next[key] = event;
		}
	}
	for (const event of serverEvents) {
		const local = termEvents[event.key];
		next[event.key] =
			local && local.course.guid === guid
				? { ...event, isActive: local.isActive, isChosen: local.isChosen }
				: event;
	}
	return next;
}

/** The term's events without an add's pending events (the add failed). */
export function withoutPendingAdd(termEvents: TermEvents, addId: number): TermEvents {
	if (pendingEventsOf(termEvents, addId).length === 0) {
		return termEvents;
	}
	return Object.fromEntries(
		Object.entries(termEvents).filter(([, event]) => event.pendingAdd !== addId)
	);
}

/**
 * A load's answer, with the courses written while it was out (added, removed, put back by Undo,
 * a section picked) as they are on screen: its GET may have reached the server before those
 * writes did, so the answer can miss an add or still hold a removed course. Their events on
 * screen (pending, or the server's once the write answered) win; a course removed since is
 * left out even when the answer has it.
 */
export function withLateWrites(
	loaded: TermEvents,
	shown: TermEvents,
	lateGuids: ReadonlySet<string>
): TermEvents {
	if (lateGuids.size === 0) {
		return loaded;
	}
	const merged: TermEvents = {};
	for (const [key, event] of Object.entries(loaded)) {
		if (!lateGuids.has(event.course.guid)) {
			merged[key] = event;
		}
	}
	for (const [key, event] of Object.entries(shown)) {
		if (lateGuids.has(event.course.guid)) {
			merged[key] = event;
		}
	}
	return merged;
}
