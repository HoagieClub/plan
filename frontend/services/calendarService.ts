import { z } from 'zod';

import type { CalendarEvent as OldCalendarEvent } from '@/types';

import { HttpRequestType, buildRequest } from './common';
import {
	RequestError,
	classifyFailure,
	failureFromResponse,
	isFailedResponse,
	recordFailure,
} from './requestFailure';

const CALENDARS_URL = `/api/hoagie/calendars/`;
const CALENDAR_EVENTS_URL = `/api/hoagie/calendar_events/`;

const CalendarEventSchema = z.object({
	id: z.number(),
	calendar: z.number(), // Calendar id
	course: z.any(), // Course object
	section: z.any(), // Section object
	start_time: z.string(),
	end_time: z.string(),
	start_column_index: z.number(),
	is_active: z.boolean(),
	needs_choice: z.boolean(),
	is_chosen: z.boolean(),
});

const CalendarConfigurationSchema = z.object({
	id: z.number(),
	user: z.number(), // User id
	name: z.string(),
	term: z.number(), // Term id
	calendar_events: z.array(CalendarEventSchema),
});

type CalendarConfiguration = z.infer<typeof CalendarConfigurationSchema>;
export type CalendarEvent = z.infer<typeof CalendarEventSchema>;

const CalendarEventArraySchema = z.array(CalendarEventSchema);
const CalendarConfigurationArraySchema = z.array(CalendarConfigurationSchema);

enum CalendarEventPostAction {
	AddAllCalendarEventsForCourse = 'ADD_ALL_CALENDAR_EVENTS_FOR_COURSE',
	BulkAddCalendarEvents = 'BULK_ADD_CALENDAR_EVENTS',
}

interface AddCoursePayload {
	guid: string;
}

interface AddCalendarEventPayload {
	guid: string;
	class_section: string;
	start_time: string;
	end_time: string;
	start_column_index: number;
	is_active: boolean;
	needs_choice: boolean;
	is_chosen: boolean;
}

interface BulkAddCalendarEventsPayload {
	events: AddCalendarEventPayload[];
}

type CalendarEventPostPayload = AddCoursePayload | BulkAddCalendarEventsPayload;

// Returns the list of all calendars for the user in term
export async function getCalendars(term: number): Promise<CalendarConfiguration[] | null> {
	try {
		const url = buildCalendarsUrl(term);
		const response = await fetch(url);

		if (isFailedResponse(response)) {
			recordFailure(failureFromResponse(response));
			return null;
		}

		const responseData = await response.json();
		const validatedData = CalendarConfigurationArraySchema.parse(
			responseData
		) as CalendarConfiguration[];
		return validatedData;
	} catch {
		recordFailure(classifyFailure(null));
		return null;
	}
}

// Returns true if user has at least one calendar in the DB for term
export async function hasCalendarForTermInDB(term: number): Promise<boolean> {
	const calendars = await getCalendars(term);
	return calendars && calendars.length > 0;
}

// Creates a calendar with the name calendarName in term
export async function createCalendar(
	calendarName: string,
	term: number
): Promise<CalendarConfiguration | null> {
	try {
		const url = buildCalendarsUrl(term);
		const response = await fetch(
			url,
			buildRequest(HttpRequestType.PUT, null, { calendar_name: calendarName })
		);

		if (isFailedResponse(response)) {
			recordFailure(failureFromResponse(response));
			return null;
		}

		const responseData = await response.json();
		const validatedData = CalendarConfigurationSchema.parse(responseData) as CalendarConfiguration;
		return validatedData;
	} catch {
		recordFailure(classifyFailure(null));
		return null;
	}
}

// Renames a calendar from calendarName to newCalendarName in term
export async function renameCalendar(
	calendarName: string,
	newCalendarName: string,
	term: number
): Promise<CalendarConfiguration | null> {
	try {
		const url = buildCalendarsUrl(term);
		const response = await fetch(
			url,
			buildRequest(HttpRequestType.POST, null, {
				calendar_name: calendarName,
				new_calendar_name: newCalendarName,
				action: 'UPDATE_CALENDAR',
			})
		);

		if (isFailedResponse(response)) {
			recordFailure(failureFromResponse(response));
			return null;
		}

		const responseData = await response.json();
		const validatedData = CalendarConfigurationSchema.parse(responseData) as CalendarConfiguration;
		return validatedData;
	} catch {
		recordFailure(classifyFailure(null));
		return null;
	}
}

export async function duplicateCalendar(
	calendarName: string,
	newCalendarName: string,
	term: number
): Promise<CalendarConfiguration | null> {
	try {
		const url = buildCalendarsUrl(term);
		const response = await fetch(
			url,
			buildRequest(HttpRequestType.POST, null, {
				calendar_name: calendarName,
				new_calendar_name: newCalendarName,
				action: 'DUPLICATE_CALENDAR',
			})
		);

		if (isFailedResponse(response)) {
			recordFailure(failureFromResponse(response));
			return null;
		}

		const responseData = await response.json();
		const validatedData = CalendarConfigurationSchema.parse(responseData) as CalendarConfiguration;
		return validatedData;
	} catch {
		recordFailure(classifyFailure(null));
		return null;
	}
}

// Deletes the calendar with calendarName in term. Returns true on success.
export async function deleteCalendar(calendarName: string, term: number): Promise<boolean> {
	try {
		const url = buildCalendarsUrl(term);
		const response = await fetch(
			url,
			buildRequest(HttpRequestType.DELETE, null, { calendar_name: calendarName })
		);
		if (isFailedResponse(response)) {
			recordFailure(failureFromResponse(response));
			return false;
		}
		return true;
	} catch {
		recordFailure(classifyFailure(null));
		return false;
	}
}

// Returns the list of all events in calendar with calendarName for term
export async function getCalendarEvents(
	calendarName: string,
	term: number
): Promise<CalendarEvent[] | null> {
	try {
		const url = buildCalendarEventsUrl(calendarName, term);
		const response = await fetch(url);

		if (isFailedResponse(response)) {
			recordFailure(failureFromResponse(response));
			return null;
		}

		const responseData = await response.json();
		const validatedData = CalendarEventArraySchema.parse(responseData) as CalendarEvent[];

		return validatedData;
	} catch {
		recordFailure(classifyFailure(null));
		return null;
	}
}

// Adds the course with guid to calendar with calendarName in term
export async function addCourseToCalendar(
	calendarName: string,
	term: number,
	guid: string
): Promise<CalendarEvent[] | null> {
	return performPostCalendarOperation(
		calendarName,
		term,
		CalendarEventPostAction.AddAllCalendarEventsForCourse,
		{ guid: guid }
	);
}

// Converts 12-hour time "H:MM AM/PM" to 24-hour time "HH:MM:SS" for backend
const convertTo24HourFormat = (time12: string): string => {
	const [time, period] = time12.split(' ');
	const [hourStr, minuteStr] = time.split(':');
	let hour = parseInt(hourStr, 10);

	if (period === 'PM' && hour !== 12) {
		hour += 12;
	} else if (period === 'AM' && hour === 12) {
		hour = 0;
	}

	return `${hour.toString().padStart(2, '0')}:${minuteStr}:00`;
};

// Adds multiple calendarEvents to calendar with calendarName in term (single request)
export async function bulkAddCalendarEventsToCalendar(
	calendarName: string,
	term: number,
	calendarEvents: OldCalendarEvent[]
): Promise<CalendarEvent[] | null> {
	const events = calendarEvents.map((event) => ({
		guid: event.course.guid,
		class_section: event.section.class_section,
		start_time: convertTo24HourFormat(event.startTime),
		end_time: convertTo24HourFormat(event.endTime),
		start_column_index: event.startColumnIndex,
		is_active: event.isActive,
		needs_choice: event.needsChoice,
		is_chosen: event.isChosen,
	}));

	return performPostCalendarOperation(
		calendarName,
		term,
		CalendarEventPostAction.BulkAddCalendarEvents,
		{ events }
	);
}

// Helper function to perform POST operations for calendar events
async function performPostCalendarOperation(
	calendarName: string,
	term: number,
	action: CalendarEventPostAction,
	payload: CalendarEventPostPayload
): Promise<CalendarEvent[] | null> {
	try {
		const url = buildCalendarEventsUrl(calendarName, term, { action: action });
		const response = await fetch(url, buildRequest(HttpRequestType.POST, null, payload));

		if (isFailedResponse(response)) {
			recordFailure(failureFromResponse(response));
			return null;
		}

		const rawData = await response.json();
		const validatedData = CalendarEventArraySchema.parse(rawData) as CalendarEvent[];
		return validatedData;
	} catch {
		recordFailure(classifyFailure(null));
		return null;
	}
}

// Deletes the course with guid from calendar with calendarName in term
export async function deleteCourseFromCalendar(
	calendarName: string,
	term: number,
	guid: string
): Promise<void> {
	const url = buildCalendarEventsUrl(calendarName, term);
	const response = await fetch(
		url,
		buildRequest(HttpRequestType.DELETE, null, { guid: guid })
	).catch(() => {
		throw new RequestError(classifyFailure(null), 'Failed to delete course');
	});

	if (isFailedResponse(response)) {
		throw new RequestError(failureFromResponse(response), 'Failed to delete course');
	}
}

// Sets classSection of the course with guid as picked (chosen) or not in calendar with
// calendarName in term. The wanted state is sent, not a toggle, so a second tab or device
// can't invert it.
export async function invertSectionInCalendar(
	calendarName: string,
	term: number,
	guid: string,
	classSection: string,
	chosen: boolean
): Promise<void> {
	const url = buildCalendarEventsUrl(calendarName, term);
	const response = await fetch(
		url,
		buildRequest(HttpRequestType.PUT, null, { guid: guid, classSection: classSection, chosen })
	).catch(() => {
		throw new RequestError(classifyFailure(null), 'Failed to update section');
	});

	if (isFailedResponse(response)) {
		throw new RequestError(failureFromResponse(response), 'Failed to update section');
	}
}

function buildCalendarsUrl(term: number): string {
	const encodedTerm = encodeURIComponent(term.toString());

	return `${CALENDARS_URL}${encodedTerm}`;
}

function buildCalendarEventsUrl(
	calendarName: string,
	term: number,
	queryParams?: Record<string, string | number | boolean>
): string {
	const encodedCalendarName = encodeURIComponent(calendarName.toString());
	const encodedTerm = encodeURIComponent(term.toString());

	const baseUrl = `${CALENDAR_EVENTS_URL}${encodedCalendarName}/${encodedTerm}`;

	if (queryParams && Object.keys(queryParams).length > 0) {
		const searchParams = new URLSearchParams();
		Object.entries(queryParams).forEach(([key, value]) => {
			searchParams.append(key, String(value));
		});
		return `${baseUrl}?${searchParams.toString()}`;
	}

	return baseUrl;
}
