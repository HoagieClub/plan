import { useEffect, useMemo, useState } from 'react';

import { create } from 'zustand';

import {
	addCourseToCalendar,
	bulkAddCalendarEventsToCalendar,
	deleteCourseFromCalendar,
	getCalendarEvents,
	invertSectionInCalendar,
} from '@/services/calendarService';
import type { CalendarEvent } from '@/services/calendarService';
import {
	failureMessage,
	failureOf,
	takeLastFailure,
	type RequestFailure,
} from '@/services/requestFailure';
import type {
	CalendarEvent as OldCalendarEvent,
	/* ClassMeeting, */ Course /* Section */,
} from '@/types';
import {
	committedMeetings,
	findEventConflicts,
	clampGridRow,
	minutesToGridRow,
	timeToMinutes,
} from '@/utils/calendarConflicts';
import type { Meeting } from '@/utils/calendarConflicts';
import { assignCourseSlots, courseCode, type ColorableCourse } from '@/utils/courseColors';
import {
	predictAddedEvents,
	reconcileAdd,
	withLateWrites,
	withoutPendingAdd,
} from '@/utils/optimisticAdd';

import { useFilterStore } from './filterSlice';
import { computeAddRecentSearch, type RecentSearchesSlice } from './recentSearchesSlice';

// fromLoad: the failure was loading the calendar (cleared once a load of it succeeds)
// retry: what the alert's retry button runs instead of reloading the calendar's events
export type SaveError = {
	message: string;
	sessionExpired: boolean;
	fromLoad?: boolean;
	retry?: () => void;
};

/** The alert for a failed save: what failed, or "log in again" for an expired session. */
function saveErrorFor(action: string, failure: RequestFailure | null): SaveError {
	return {
		message: failureMessage(action, failure),
		sessionExpired: Boolean(failure?.sessionExpired),
	};
}

interface CalendarStore extends RecentSearchesSlice {
	// Database id of the active calendar ('' while none)
	activeCalendarId: string;
	activeCalendarName: string;
	calendarSearchResults: Course[];
	// Search result being hovered or focused; Calendar.tsx draws its sections as ghosts
	previewCourse: Course | null;
	// Course whose blocks are emphasized (hovering or focusing it in Selected Courses or on the grid)
	highlightedCourseGuid: string | null;
	// Map of term id to (guid, section id, column) to calendar event
	selectedCourses: Record<string, Record<string, OldCalendarEvent>>;
	// Term id -> id of the calendar whose events selectedCourses[term] holds. A keepShown
	// reload keeps what is on screen only when it matches the active calendar (a term switch
	// briefly pairs the new term's events with the old calendar id).
	eventsCalendarId: Record<string, string>;
	error: string | null;
	// A save that failed (shown in the calendar page's alert strip; never silent). With
	// sessionExpired, the login expired: changes are not attempted until the user logs in.
	saveError: SaveError | null;
	loading: boolean;
	eventsLoading: boolean;
	// The last remove or section change, undoable for a few seconds ("Removed COS 226 · Undo")
	// fromKeyboard: the remove was a keyboard press, so the Undo button takes focus (`at`: when)
	// run: true when it put the change back, false when it did nothing (already run, or the login
	// has expired), so "Restored" is said only when something was restored
	undo: { message: string; run: () => boolean; fromKeyboard?: boolean; at?: number } | null;
	clearUndo: () => void;
	// Courses whose add is being saved, by addingKey(calendar id, guid): the "+" of a result
	// shown without its sections waits on this. Per calendar, so an add still saving on one
	// calendar does not block the same course's "+" on another (and a rename keeps the mark)
	addingCourses: Record<string, true>;

	// Loads courses for a given semester. keepShown: a reload of the calendar on screen keeps its
	// events until the answer comes (after a failed save, no blank flash)
	loadCourses: (semester: string, options?: { keepShown?: boolean }) => Promise<void>;
	setCalendarSearchResults: (results: Course[]) => void; // Sets search results
	// Adds all of a course's sections. Shown at once (pending) when the search result has its
	// sections, then swapped for the server's events; resolves once the save is done
	addCourse: (course: Course) => Promise<void>;
	removeCourse: (sectionKey: string, options?: { fromKeyboard?: boolean }) => void; // Removes all instances of a course from selectedCourses and selectedSections
	// Activates a selected section (`undoable: false` for the undo itself)
	// fromKeyboard: picked with Enter or Space, so the Undo button takes focus
	// Returns false when nothing changed (no calendar, or the login has expired)
	activateSection: (
		event: OldCalendarEvent,
		options?: { undoable?: boolean; fromKeyboard?: boolean }
	) => boolean;
	setError: (error: string | null) => void;
	setSaveError: (saveError: SaveError | null) => void;
	setLoading: (loading: boolean) => void;
	setActiveCalendarName: (name: string) => void;
	setActiveCalendarId: (id: string) => void;
	setPreviewCourse: (course: Course | null) => void;
	clearPreviewCourse: (guid: string) => void; // Clears the preview only if it is this course
	setHighlightedCourse: (guid: string | null) => void;
	clearHighlightedCourse: (guid: string) => void; // Clears the highlight only if it is this course

	// Getters
	getSelectedCourses: (semester: string) => OldCalendarEvent[];
}

export const DEFAULT_CALENDAR_NAME = 'New Calendar';
// `error` while the active calendar's events could not be loaded (not an empty calendar)
export const CALENDAR_LOAD_FAILED = 'Failed to load calendar';

// Converts 24-hour time "HH:MM:SS" to 12-hour time "H:MM AM/PM"
const convertTo12HourFormat = (time24: string): string => {
	const [hourStr, minuteStr] = time24.split(':');
	let hour = parseInt(hourStr, 10);
	const minute = minuteStr;
	const period = hour >= 12 ? 'PM' : 'AM';

	if (hour === 0) {
		hour = 12;
	} else if (hour > 12) {
		hour -= 12;
	}

	return `${hour}:${minute} ${period}`;
};

// Grid row for a 12-hour time string. The row math lives in utils/calendarConflicts.ts
// so the hover preview places ghosts on exactly the same rows.
// An unparseable time gives row 0, which Calendar.tsx treats as "not drawable".
const calculateGridRow = (timeString: string) => {
	const minutes = timeToMinutes(timeString);
	return minutes === null ? 0 : clampGridRow(minutesToGridRow(minutes));
};

function transformToOldCalendarEvent(event: CalendarEvent): OldCalendarEvent {
	const startTime12h = convertTo12HourFormat(event.start_time);
	const endTime12h = convertTo12HourFormat(event.end_time);

	return {
		key: `guid: ${event.course.guid}, section id: ${event.section.id}, column: ${event.start_column_index}`,
		eventId: event.id,
		course: event.course,
		section: event.section,
		startTime: startTime12h,
		endTime: endTime12h,
		startColumnIndex: event.start_column_index,
		startRowIndex: calculateGridRow(startTime12h),
		endRowIndex: calculateGridRow(endTime12h),
		isActive: event.is_active,
		needsChoice: event.needs_choice,
		isChosen: event.is_chosen,
	};
}

// Logged out: re-show the alert (a new object, even if dismissed) and block the change
function blockedByExpiredLogin(
	get: () => CalendarStore,
	set: (partial: Partial<CalendarStore>) => void
): boolean {
	const error = get().saveError;
	if (!error?.sessionExpired) {
		return false;
	}
	set({ saveError: { ...error } });
	return true;
}

// Writes to one calendar run one after another, in the order they were made, so an undo (or a
// quick remove and re-add) can never reach the server before the change it follows. Keyed by
// the calendar's database id: every term's first calendar is called "New Calendar", and a
// rename keeps the id.
const writeQueues = new Map<string, Promise<unknown>>();

// Once the page is going away ("Leave" on the unload warning), writes that have not started are
// not sent: the one in flight may still land (keepalive), but a later one landing while an
// earlier one was dropped would leave the server in a state the user never saw
let pageHidden = false;
export function setPageHidden(hidden: boolean) {
	pageHidden = hidden;
}
if (typeof window !== 'undefined') {
	window.addEventListener('pagehide', () => setPageHidden(true));
	// Back from the back/forward cache: the page is live again
	window.addEventListener('pageshow', () => setPageHidden(false));
}
class PageHiddenWrite extends Error {}

export function queueWrite<T>(calendarId: string, write: () => Promise<T>): Promise<T> {
	const previous = writeQueues.get(calendarId) ?? Promise.resolve();
	pendingWrites += 1;
	const next = previous
		.catch(() => undefined)
		.then(() => (pageHidden ? Promise.reject(new PageHiddenWrite()) : write()))
		.finally(() => {
			pendingWrites -= 1;
		});
	writeQueues.set(
		calendarId,
		next.catch(() => undefined)
	);
	return next;
}

// Courses being added, as `${calendar id}:${guid}`, each to its add's id (see addCourse). A
// remove of the pending course ends its hold, so the next "+" is a new add (stress 5 M1)
const addsInFlight = new Map<string, number>();
/**
 * The key of a course's add on one calendar (addingCourses, and the one-add-at-a-time guard).
 * By calendar id, as the write queue is: a rename keeps it, and a same-named calendar has its own.
 */
export const addingKey = (calendarId: string, guid: string) => `${calendarId}:${guid}`;

// An add no longer holds its course: the "+" takes a new add again
function releaseAdd(
	set: (update: (state: CalendarStore) => Partial<CalendarStore>) => void,
	addKey: string
) {
	addsInFlight.delete(addKey);
	set((state) => {
		const { [addKey]: _done, ...rest } = state.addingCourses;
		return { addingCourses: rest };
	});
}

// Loads still out, each with the courses written on its calendar (by id) since it started: its
// answer may not show those writes (see withLateWrites)
const loadsOut = new Set<{ calendarId: string; lateGuids: Set<string> }>();
// A write to a course is about to be queued: loads already out answer from before it
function noteLateWrite(calendarId: string, guid: string) {
	for (const load of loadsOut) {
		if (load.calendarId === calendarId) {
			load.lateGuids.add(guid);
		}
	}
}

// Each add has an id; its pending events carry it (pendingAdd). Writes queued behind an add
// that failed (a pick, remove or Undo of its pending course) are not sent: the server never
// had the course. The Undo built on a pending course is remembered, to drop it if the add fails.
let nextAddId = 1;
const failedAdds = new Set<number>();
const undoAddIds = new WeakMap<object, number>();
const addFailed = (addId: number | undefined) => addId !== undefined && failedAdds.has(addId);

// Failed section saves per calendar id: a section click queued before a failure is not sent
const sectionSaveFailures = new Map<string, number>();
class SkippedWrite extends Error {}

// Reload a calendar's term once its queued writes are done (once, however many failed), if it
// is still the one on screen. By calendar id: a same-named calendar of another term is not it.
const reloadsPending = new Set<string>();
function reloadAfterWrites(get: () => CalendarStore, calendarId: string, term: string) {
	if (reloadsPending.has(calendarId)) {
		return;
	}
	reloadsPending.add(calendarId);
	void (writeQueues.get(calendarId) ?? Promise.resolve()).then(() => {
		reloadsPending.delete(calendarId);
		if (get().activeCalendarId === calendarId) {
			void get().loadCourses(term, { keepShown: true });
		}
	});
}

/**
 * Resolves once the writes queued for this calendar (by database id) have finished (failed
 * ones included). Rename, delete and duplicate wait for it, so a queued save never goes to an
 * old name.
 */
export function whenWritesDone(calendarId: string): Promise<void> {
	return (writeQueues.get(calendarId) ?? Promise.resolve()).then(() => undefined);
}

/** Writes still queued or in flight, for any calendar (the page warns before unload). */
export function hasPendingWrites(): boolean {
	return pendingWrites > 0;
}
let pendingWrites = 0;

// A course put back by Undo keeps its old row in Selected Courses: its order from before the
// remove, by `${calendarId}:${guid}`, for loads of that calendar later in this visit
const restoredRowOrders = new Map<string, number>();

/** A course's row order: the lowest of its events' (rowOrder, else database id). */
function rowOrderOf(events: readonly OldCalendarEvent[]): number | undefined {
	const orders = events
		.map((event) => event.rowOrder ?? event.eventId)
		.filter((order): order is number => order !== undefined);
	return orders.length > 0 ? Math.min(...orders) : undefined;
}

// Undo a remove: put the course's events back exactly (sections, picks, hidden options)
function restoreCourse(
	get: () => CalendarStore,
	set: (
		partial: Partial<CalendarStore> | ((state: CalendarStore) => Partial<CalendarStore>)
	) => void,
	name: string,
	term: string,
	events: Record<string, OldCalendarEvent>
): boolean {
	// Once only: a second press (a double-click on Undo) would re-add the course again
	if (!get().undo) {
		return false;
	}
	// Logged out: nothing is sent (the alert says so again), and the offer goes away
	if (blockedByExpiredLogin(get, set)) {
		set({ undo: null });
		return false;
	}
	set((state) => ({
		undo: null,
		selectedCourses: {
			...state.selectedCourses,
			[term]: { ...(state.selectedCourses[term] ?? {}), ...events },
		},
	}));
	// Its row from before the remove, kept when the server's new ids come back
	const calendarId = get().activeCalendarId;
	const rowOrder = rowOrderOf(Object.values(events));
	// A course removed while its add was pending: not sent if that add failed (its failure
	// already took the course away)
	const addId = Object.values(events).find((event) => event.pendingAdd !== undefined)?.pendingAdd;
	const restoredGuid = Object.values(events)[0]?.course.guid;
	if (restoredGuid) {
		noteLateWrite(calendarId, restoredGuid);
	}
	queueWrite(calendarId, () =>
		addFailed(addId)
			? Promise.reject(new SkippedWrite())
			: bulkAddCalendarEventsToCalendar(name, Number(term), Object.values(events))
	)
		.then((saved) => {
			if (!saved) {
				throw new Error('restore failed');
			}
			if (get().activeCalendarName !== name) {
				return;
			}
			// The server gives the events new ids: swap them in, at the course's old row
			const restored: Record<string, OldCalendarEvent> = {};
			for (const event of saved) {
				const transformed = transformToOldCalendarEvent(event);
				restored[transformed.key] =
					rowOrder === undefined ? transformed : { ...transformed, rowOrder };
			}
			if (rowOrder !== undefined && saved.length > 0) {
				restoredRowOrders.set(`${calendarId}:${saved[0].course.guid}`, rowOrder);
			}
			set((state) => ({
				selectedCourses: {
					...state.selectedCourses,
					[term]: { ...(state.selectedCourses[term] ?? {}), ...restored },
				},
			}));
		})
		.catch((reason: unknown) => {
			if (reason instanceof SkippedWrite) {
				return;
			}
			const saveError = saveErrorFor('undo the removal', takeLastFailure());
			// What the server has now is unknown (the bulk add may have half-run): reload it
			if (get().activeCalendarName === name) {
				void get().loadCourses(term, { keepShown: true });
			}
			set({ saveError });
		});
	return true;
}

const useCalendarStore = create<CalendarStore>()((set, get) => ({
	activeCalendarId: '',
	activeCalendarName: '',
	calendarSearchResults: [],
	previewCourse: null,
	highlightedCourseGuid: null,
	selectedCourses: {},
	eventsCalendarId: {},
	recentSearches: [],
	error: null,
	saveError: null,
	loading: false,
	eventsLoading: false,
	undo: null,
	clearUndo: () => set({ undo: null }),
	addingCourses: {},
	clearRecentSearches: () => set({ recentSearches: [] }),
	addRecentSearch: (query) =>
		set((state) => ({ recentSearches: computeAddRecentSearch(state.recentSearches, query) })),

	// `loading` is the search's ("Searching…"): a load sets eventsLoading only
	loadCourses: async (semester: string, { keepShown = false } = {}) => {
		const name = get().activeCalendarName;
		const calendarId = get().activeCalendarId;
		if (!name) {
			return;
		}

		// A reload of the calendar already on screen keeps what it shows if the load fails
		const shown =
			get().eventsCalendarId[semester] === calendarId ? get().selectedCourses[semester] : undefined;
		// Clear this term's events so a previous calendar's events never show under this one
		// (a reload of the same calendar with keepShown keeps them until the answer comes)
		set((state) => ({
			eventsLoading: true,
			error: null,
			...(keepShown && shown
				? {}
				: { selectedCourses: { ...state.selectedCourses, [semester]: {} } }),
			eventsCalendarId: { ...state.eventsCalendarId, [semester]: calendarId },
		}));

		// Adds from now on may reach the server after this load's GET (stress3 M2)
		const load = { calendarId, lateGuids: new Set<string>() };
		loadsOut.add(load);
		let events: Awaited<ReturnType<typeof getCalendarEvents>>;
		try {
			// After this calendar's queued writes, so the answer includes them (a reload in the
			// middle of a burst of clicks showed a mid-queue state)
			await (writeQueues.get(calendarId) ?? Promise.resolve());
			events = await getCalendarEvents(name, Number(semester));
		} finally {
			loadsOut.delete(load);
		}

		// The active calendar changed while we were fetching (also a switch to a same-named
		// calendar: the id differs); drop this stale response
		if (!get().activeCalendarName || get().activeCalendarId !== calendarId) {
			// A newer loadCourses owns eventsLoading unless no calendar is active at all
			if (!get().activeCalendarName) {
				set({ eventsLoading: false });
			}
			return;
		}
		// Same calendar, renamed while we were fetching (stress 5 #2): its answer is still this
		// calendar's. A failed one may be the GET reaching the old name after the rename, so ask
		// again under the new name, keeping what is shown
		if (get().activeCalendarName !== name && !events) {
			void get().loadCourses(semester, { keepShown: true });
			return;
		}

		if (!events) {
			set((state) => ({
				eventsLoading: false,
				error: CALENDAR_LOAD_FAILED,
				saveError: { ...saveErrorFor('load your calendar', takeLastFailure()), fromLoad: true },
				// Not an empty schedule on screen (stress #35): what was there before stays
				...(shown ? { selectedCourses: { ...state.selectedCourses, [semester]: shown } } : {}),
			}));
			return;
		}

		const eventsRecord: Record<string, OldCalendarEvent> = {};
		for (const event of events) {
			const transformed = transformToOldCalendarEvent(event);
			// A course put back by Undo earlier in this visit keeps its old row
			const rowOrder = restoredRowOrders.get(`${calendarId}:${event.course.guid}`);
			eventsRecord[transformed.key] =
				rowOrder === undefined ? transformed : { ...transformed, rowOrder };
		}
		set((state) => ({
			selectedCourses: {
				...state.selectedCourses,
				// A course added, removed, put back or picked while the load was out stays as
				// it is on screen (stress3 M2, audit4 C4-1)
				[semester]: withLateWrites(
					eventsRecord,
					state.selectedCourses[semester] ?? {},
					load.lateGuids
				),
			},
			eventsCalendarId: { ...state.eventsCalendarId, [semester]: calendarId },
			eventsLoading: false,
			// A "couldn't load" alert from before is out of date now (stress #36)
			...(state.saveError?.fromLoad ? { saveError: null } : {}),
		}));
	},
	setCalendarSearchResults: (results) => set({ calendarSearchResults: results }),
	setError: (error) => set({ error }),
	setSaveError: (saveError) => set({ saveError }),
	setLoading: (loading) => set({ loading }),

	addCourse: async (course: Course) => {
		const name = get().activeCalendarName;
		if (!name) {
			set({ error: 'No calendar selected yet. Please try again.' });
			return;
		}

		const term = course.guid.substring(0, 4);
		// A result left from another term (the list outlives a term switch for a moment) would
		// land in that term's calendar of the same name, silently
		const shownTerm = useFilterStore.getState().termFilter;
		if (shownTerm && term !== shownTerm) {
			return;
		}
		const termCourses = get().selectedCourses[term] ?? {};

		if (Object.values(termCourses).some((event) => event.course.guid === course.guid)) {
			// TODO: Return a snackbar/toast or something nice if the course is already added
			return;
		}
		if (blockedByExpiredLogin(get, set)) {
			return;
		}
		// One add per course at a time: a double-click sent two or three POSTs, and a later
		// answer (all sections unpicked) could overwrite a pick made in between
		const calendarId = get().activeCalendarId;
		const addKey = addingKey(calendarId, course.guid);
		if (addsInFlight.has(addKey)) {
			return;
		}
		const addId = nextAddId++;
		addsInFlight.set(addKey, addId);
		// The course's events as the server will create them, drawn at once as pending (null:
		// the result lacks data for an exact drawing, so the "+" shows it is waiting instead)
		const predicted = predictAddedEvents(course);
		const optimisticId = predicted ? addId : null;
		// An undo from before this add would act on a calendar that has changed since. `loading`
		// is the search's ("Searching…"), so an add leaves it alone
		set((state) => {
			const update: Partial<CalendarStore> = {
				error: null,
				undo: null,
				addingCourses: { ...state.addingCourses, [addKey]: true },
			};
			if (predicted) {
				const pending: Record<string, OldCalendarEvent> = {};
				for (const event of predicted) {
					const transformed = transformToOldCalendarEvent(event);
					if (!(transformed.key in pending)) {
						pending[transformed.key] = { ...transformed, eventId: undefined, pendingAdd: addId };
					}
				}
				update.selectedCourses = {
					...state.selectedCourses,
					[term]: { ...(state.selectedCourses[term] ?? {}), ...pending },
				};
			}
			return update;
		});

		noteLateWrite(calendarId, course.guid);

		try {
			const addCourseResponse = await queueWrite(calendarId, async () => {
				const answer = await addCourseToCalendar(name, Number(term), course.guid);
				// Marked before the next queued write starts, so writes built on it are skipped
				if (!answer) {
					failedAdds.add(addId);
				}
				return answer;
			});
			if (!addCourseResponse) {
				throw new Error('Failed to add course to calendar');
			}

			// The user switched calendars while this request was in flight
			if (get().activeCalendarName !== name) {
				return;
			}

			const serverEvents = addCourseResponse.map(transformToOldCalendarEvent);
			set((state) => ({
				selectedCourses: {
					...state.selectedCourses,
					[term]: reconcileAdd(state.selectedCourses[term] ?? {}, optimisticId, serverEvents),
				},
			}));
		} catch {
			failedAdds.add(addId);
			// Take the pending course away again, with any Undo built on it
			if (get().activeCalendarName === name) {
				set((state) => ({
					selectedCourses: {
						...state.selectedCourses,
						[term]: withoutPendingAdd(state.selectedCourses[term] ?? {}, addId),
					},
					undo: state.undo && undoAddIds.get(state.undo) === addId ? null : state.undo,
				}));
			}
			set({
				error: 'Failed to add course. Please try again.',
				saveError: saveErrorFor(`add ${courseCode(course)}`, takeLastFailure()),
			});
		} finally {
			// Unless a remove ended this add's hold and a newer add of the course holds the key
			if (addsInFlight.get(addKey) === addId) {
				releaseAdd(set, addKey);
			}
		}
	},

	// A different calendar (tab, term switch or rename): the last change's undo belongs to the
	// old one, so it is dropped rather than replayed here
	setActiveCalendarName: (name: string) =>
		set((state) => ({
			activeCalendarName: name,
			undo: null,
			// A failed save of the calendar left behind is not news on this one (an expired
			// login still is)
			saveError: state.saveError?.sessionExpired ? state.saveError : null,
		})),
	setActiveCalendarId: (id: string) => set({ activeCalendarId: id }),
	setPreviewCourse: (course) => {
		if (get().previewCourse?.guid !== course?.guid) {
			set({ previewCourse: course });
		}
	},
	clearPreviewCourse: (guid) => {
		if (get().previewCourse?.guid === guid) {
			set({ previewCourse: null });
		}
	},
	setHighlightedCourse: (guid) => {
		if (get().highlightedCourseGuid !== guid) {
			set({ highlightedCourseGuid: guid });
		}
	},
	clearHighlightedCourse: (guid) => {
		if (get().highlightedCourseGuid === guid) {
			set({ highlightedCourseGuid: null });
		}
	},

	activateSection: (clickedSection, { undoable = true, fromKeyboard = false } = {}) => {
		const name = get().activeCalendarName;
		if (!name) {
			return false;
		}

		if (blockedByExpiredLogin(get, set)) {
			return false;
		}

		const term = clickedSection.course.guid.substring(0, 4);
		const termCourses = get().selectedCourses[term] ?? {};
		const sections = Object.values(termCourses);

		// get id of clicked section for course
		const sectionsPerGroupping = sections.filter(
			(section) =>
				section.course.guid === clickedSection.course.guid &&
				section.section.id === clickedSection.section.id
		).length;

		// check if there is only one active section for the class type
		const isActiveSingle =
			sections.filter(
				(section) =>
					section.course.guid === clickedSection.course.guid &&
					section.isActive &&
					section.section.class_type === clickedSection.section.class_type
			).length <= sectionsPerGroupping;

		// Build only the changed entries, then spread on top of the existing record
		const updates: Record<string, OldCalendarEvent> = {};
		for (const section of sections) {
			if (section.course.guid !== clickedSection.course.guid) {
				continue;
			}
			if (section.section.id === clickedSection.section.id) {
				updates[section.key] = { ...section, isChosen: !section.isChosen };
			} else if (isActiveSingle && clickedSection.isActive) {
				if (section.section.class_type === clickedSection.section.class_type) {
					updates[section.key] = { ...section, isActive: true, isChosen: false };
				}
			} else if (section.section.class_type === clickedSection.section.class_type) {
				updates[section.key] = {
					...section,
					isActive: section.key === clickedSection.key,
					isChosen: section.key === clickedSection.key,
				};
			}
		}

		// Undo restores the type's previous choice: picking the section that was chosen before,
		// or clicking the same section again when none was (each is one more invert on the server)
		const type = clickedSection.section.class_type;
		const previousChoice = sections.find(
			(section) =>
				section.course.guid === clickedSection.course.guid &&
				section.section.class_type === type &&
				section.isChosen
		);
		let undo: CalendarStore['undo'] = null;
		if (undoable) {
			const target = previousChoice ?? clickedSection;
			undo = {
				message: `Changed ${courseCode(clickedSection.course)} ${type || 'section'}`,
				run: () => {
					// Once only (a double-click on Undo would toggle the section back again)
					if (get().undo !== undo) {
						return false;
					}
					set({ undo: null });
					const current = Object.values(get().selectedCourses[term] ?? {}).find(
						(section) =>
							section.course.guid === target.course.guid && section.section.id === target.section.id
					);
					return current ? get().activateSection(current, { undoable: false }) : false;
				},
				fromKeyboard,
				at: Date.now(),
			};
			if (clickedSection.pendingAdd !== undefined) {
				undoAddIds.set(undo, clickedSection.pendingAdd);
			}
			set({ undo });
		}

		// Update UI immediately
		set((state) => ({
			selectedCourses: {
				...state.selectedCourses,
				[term]: { ...(state.selectedCourses[term] ?? {}), ...updates },
			},
		}));

		// Persist to DB in background, in order with this calendar's other writes
		const guid = clickedSection.course.guid;
		const classSection = clickedSection.section.class_section;

		// The server inverts a section relative to what it has, so a click queued behind a failed
		// one would be applied to a state the user never saw: it is not sent (see below)
		const calendarId = get().activeCalendarId;
		const failuresAtClick = sectionSaveFailures.get(calendarId) ?? 0;
		// A pick on a course whose add then failed is not sent either (its failure took it away)
		const addId = clickedSection.pendingAdd;
		noteLateWrite(calendarId, guid);
		queueWrite(calendarId, () =>
			(sectionSaveFailures.get(calendarId) ?? 0) === failuresAtClick && !addFailed(addId)
				? invertSectionInCalendar(name, Number(term), guid, classSection, !clickedSection.isChosen)
				: Promise.reject(new SkippedWrite())
		).catch((reason: unknown) => {
			if (reason instanceof SkippedWrite) {
				return;
			}
			sectionSaveFailures.set(calendarId, (sectionSaveFailures.get(calendarId) ?? 0) + 1);
			const saveError = saveErrorFor(
				`save the ${courseCode(clickedSection.course)} section change`,
				failureOf(reason)
			);
			// Any Undo on offer here was built on the change that failed (the calendar reloads below)
			set((state) => ({
				undo: state.activeCalendarName === name ? null : state.undo,
				...(state.activeCalendarName === name ? { error: 'Failed to save section change' } : {}),
				saveError,
			}));
			// Rather than patch keys back (later clicks were built on top of this one), show what
			// the server has once this calendar's queue is done
			reloadAfterWrites(get, calendarId, term);
		});
		return true;
	},

	removeCourse: (sectionKey, { fromKeyboard = false } = {}) => {
		const name = get().activeCalendarName;
		if (!name) {
			return;
		}

		const currentState = get();
		const term = Object.keys(currentState.selectedCourses).find(
			(semester) => sectionKey in currentState.selectedCourses[semester]
		);

		if (!term) {
			return;
		}

		const termCourses = currentState.selectedCourses[term];
		const courseToRemove = termCourses[sectionKey]?.course.guid;

		if (!courseToRemove) {
			return;
		}
		if (blockedByExpiredLogin(get, set)) {
			return;
		}
		const removedCode = courseCode(termCourses[sectionKey].course);
		// Its Undo carries the row order on the events; a later "+" starts a new row at the end
		restoredRowOrders.delete(`${currentState.activeCalendarId}:${courseToRemove}`);

		// Capture the events being removed for rollback
		const removedEvents: Record<string, OldCalendarEvent> = {};
		for (const [key, event] of Object.entries(termCourses)) {
			if (event.course.guid === courseToRemove) {
				removedEvents[key] = event;
			}
		}

		// Update UI immediately by removing all events matching the course guid
		set((state) => {
			const currentTermCourses = state.selectedCourses[term] ?? {};
			const updatedCourses = { ...currentTermCourses };
			for (const key of Object.keys(updatedCourses)) {
				if (updatedCourses[key].course.guid === courseToRemove) {
					delete updatedCourses[key];
				}
			}
			return {
				selectedCourses: {
					...state.selectedCourses,
					[term]: updatedCourses,
				},
				// Its row unmounts without a mouse leave, so drop its highlight here
				highlightedCourseGuid:
					state.highlightedCourseGuid === courseToRemove ? null : state.highlightedCourseGuid,
			};
		});

		const undo = {
			message: `Removed ${removedCode}`,
			run: () => restoreCourse(get, set, name, term, removedEvents),
			fromKeyboard,
			at: Date.now(),
		};
		// Removed while its add is pending: the DELETE goes after the add (queue order), and is
		// not sent if the add failed
		const addId = Object.values(removedEvents).find(
			(event) => event.pendingAdd !== undefined
		)?.pendingAdd;
		if (addId !== undefined) {
			undoAddIds.set(undo, addId);
			// The next "+" is a new add (its POST goes after this DELETE), not a double press
			const addKey = addingKey(currentState.activeCalendarId, courseToRemove);
			if (addsInFlight.get(addKey) === addId) {
				releaseAdd(set, addKey);
			}
		}
		set({ undo });

		// Persist to DB in background, in order with this calendar's other writes
		noteLateWrite(currentState.activeCalendarId, courseToRemove);
		queueWrite(currentState.activeCalendarId, () =>
			addFailed(addId)
				? Promise.resolve()
				: deleteCourseFromCalendar(name, Number(term), courseToRemove)
		).catch((reason: unknown) => {
			const saveError = saveErrorFor(`remove ${removedCode}`, failureOf(reason));
			// Only roll back if the user is still on the same calendar
			if (get().activeCalendarName !== name) {
				set({ saveError });
				return;
			}
			// The course is back, so its "Removed" undo has nothing left to undo
			set((state) => ({
				selectedCourses: {
					...state.selectedCourses,
					[term]: { ...(state.selectedCourses[term] ?? {}), ...removedEvents },
				},
				undo: state.undo === undo ? null : state.undo,
				error: 'Failed to remove course',
				saveError,
			}));
		});
	},

	// Getters
	getSelectedCourses: (semester) => Object.values(get().selectedCourses[semester] ?? {}),
}));

const NO_EVENTS: Record<string, OldCalendarEvent> = {};

// Events of the active calendar for one term. The array only changes when that
// term's events change, so it is safe to use as a memo dependency.
export function useTermEvents(semester: string): OldCalendarEvent[] {
	const record = useCalendarStore((state) => state.selectedCourses[semester] ?? NO_EVENTS);
	return useMemo(() => Object.values(record), [record]);
}

// One computed list per events record (the store replaces the record on every change),
// so all search cards and the grid share a single computation
const committedMeetingsCache = new WeakMap<Record<string, OldCalendarEvent>, Meeting[]>();

// Committed meetings (chosen or single sections) of the active calendar for one term
export function useTermCommittedMeetings(semester: string): Meeting[] {
	const record = useCalendarStore((state) => state.selectedCourses[semester] ?? NO_EVENTS);
	let meetings = committedMeetingsCache.get(record);
	if (!meetings) {
		meetings = committedMeetings(Object.values(record));
		committedMeetingsCache.set(record, meetings);
	}
	return meetings;
}

// Changes whenever the active calendar's committed sections change; debounced so a backend
// write still in flight lands before the search runs against it
export function useCommittedScheduleSignature(
	term: string,
	enabled: boolean,
	delayMs = 600
): string {
	const signature = useCalendarStore((state) => {
		if (!enabled) {
			return '';
		}
		const events = Object.values(state.selectedCourses[term] ?? {});
		const committed = events
			.filter((e) => !e.needsChoice || e.isChosen)
			.map((e) => e.key)
			.sort();
		return `${state.activeCalendarName}|${committed.join(';')}`;
	});
	const [debounced, setDebounced] = useState(signature);
	// Turning the filter on/off or switching calendars takes effect at once (adjusting state
	// during render, so the search effect sees it in the same commit). Only edits to the
	// committed sections are debounced.
	const calendarOf = (sig: string) => sig.split('|')[0];
	const immediate = !signature || !debounced || calendarOf(signature) !== calendarOf(debounced);
	if (immediate && signature !== debounced) {
		setDebounced(signature);
	}
	useEffect(() => {
		if (signature === debounced) {
			return;
		}
		const timer = window.setTimeout(() => setDebounced(signature), delayMs);
		return () => window.clearTimeout(timer);
	}, [signature, debounced, delayMs]);
	return immediate ? signature : debounced;
}

// Course colors: each course has its own slot everywhere (assignCourseSlots), so nothing is
// saved. Earlier versions saved a slot map per calendar (hoagieplan.courseColors.v2-v4.<id>);
// those keys are removed once per page load.
const OLD_COURSE_COLOR_KEYS = 'hoagieplan.courseColors.';
let oldCourseColorKeysCleared = false;

export function clearOldCourseColorKeys() {
	if (oldCourseColorKeysCleared) {
		return;
	}
	oldCourseColorKeysCleared = true;
	try {
		const storage = window.localStorage;
		const old: string[] = [];
		for (let index = 0; index < storage.length; index++) {
			const key = storage.key(index);
			if (key?.startsWith(OLD_COURSE_COLOR_KEYS)) {
				old.push(key);
			}
		}
		for (const key of old) {
			storage.removeItem(key);
		}
	} catch {
		// Storage blocked: nothing to clear
	}
}

/** The courses of a calendar for color assignment. */
function colorableCourses(events: readonly OldCalendarEvent[]): ColorableCourse[] {
	return events.map((event) => ({ guid: event.course.guid, code: courseCode(event.course) }));
}

const courseSlotsCache = new WeakMap<Record<string, OldCalendarEvent>, Map<string, number>>();

// Course guid -> slot for the active calendar's courses in one term: each course's own slot,
// the same on every calendar and after a reload
export function useCourseSlots(semester: string): Map<string, number> {
	const record = useCalendarStore((state) => state.selectedCourses[semester] ?? NO_EVENTS);
	useEffect(clearOldCourseColorKeys, []);

	let slots = courseSlotsCache.get(record);
	if (!slots) {
		slots = assignCourseSlots(colorableCourses(Object.values(record)));
		courseSlotsCache.set(record, slots);
	}
	return slots;
}

// Conflicts for one term, recomputed only when its events change
export function useTermConflicts(semester: string): Map<string, Meeting[]> {
	const events = useTermEvents(semester);
	return useMemo(() => findEventConflicts(events), [events]);
}

export default useCalendarStore;
