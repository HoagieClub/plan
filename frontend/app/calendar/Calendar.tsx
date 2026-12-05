import { type FC } from 'react';
import { useEffect, useMemo, useRef } from 'react';

import CircularProgress from '@mui/material/CircularProgress';
import { format, startOfWeek, addDays, isSameDay } from 'date-fns';
import { createPortal } from 'react-dom';

import './Calendar.css';

import useCalendarStore, {
	useCourseSlots,
	useTermConflicts,
	useTermEvents,
} from '@/store/calendarSlice';
import { useFilterStore } from '@/store/filterSlice';
import { useModalStore } from '@/store/modalSlice';
import type { CalendarEvent } from '@/types';
import {
	GRID_END_HOUR,
	GRID_HEADER_ROWS,
	formatMinutes12h,
	layoutClusterKeys,
	layoutColumns,
	minutesToGridRow,
	searchCourseMeetings,
	blockDetailLabel,
	categoryChoiceState,
	clampGridRow,
	categoryKey,
	isCancelledSection,
	meetingRoom,
	sharedSlotKeys,
	timeToMinutes,
	stripedEventKeys,
	uniqueLabels,
} from '@/utils/calendarConflicts';
import { courseCode, preferredSlot } from '@/utils/courseColors';

import CalendarBody from './CalendarBody';
import { CalendarZoomControl, useCalendarZoom } from './CalendarZoom';

const START_HOUR: number = 9;
const END_HOUR: number = GRID_END_HOUR;

// Helper function to check if an event is valid
const isEventValid = (event: CalendarEvent): boolean => {
	if (!event || !event.startRowIndex || !event.endRowIndex || !event.startColumnIndex) {
		return false;
	}
	return true;
};

interface CalendarProps {
	// Where the zoom control goes (the right end of the page's top row)
	zoomTarget?: HTMLElement | null;
}

// Picks or un-picks a block's section (stable, so the memoized cards don't re-render)
const activateSection = (event: CalendarEvent, options?: { fromKeyboard?: boolean }): void => {
	useCalendarStore.getState().activateSection(event, options);
};

export const Calendar: FC<CalendarProps> = ({ zoomTarget = null }) => {
	const calendarElementRef = useRef<HTMLDivElement>(null);
	const zoomBoxRef = useRef<HTMLDivElement>(null);
	const { termFilter } = useFilterStore((state) => state);
	const termEvents = useTermEvents(termFilter);
	// When the grid scrolls inside its box it opens 30 minutes before the first class (a
	// cancelled section is not drawn, so it does not count)
	const firstClassMinutes = useMemo(() => {
		const starts = termEvents
			.filter((event) => event.isActive && !isCancelledSection(event.section))
			.map((event) => timeToMinutes(event.startTime))
			.filter((minutes): minutes is number => minutes !== null);
		return starts.length > 0 ? Math.min(...starts) : null;
	}, [termEvents]);
	const {
		zoom,
		setZoom,
		style: zoomStyle,
		hourPx,
	} = useCalendarZoom(zoomBoxRef, calendarElementRef, firstClassMinutes);
	const conflicts = useTermConflicts(termFilter);
	const activeCalendarId = useCalendarStore((state) => state.activeCalendarId);
	const courseSlots = useCourseSlots(termFilter);
	const highlightedCourseGuid = useCalendarStore((state) => state.highlightedCourseGuid);
	const previewCourse = useCalendarStore((state) => state.previewCourse);
	// No calendar yet means loading, unless loading the calendars failed (the alert says so)
	const showLoading = useCalendarStore(
		(state) => state.eventsLoading || (!state.activeCalendarName && !state.saveError?.fromLoad)
	);

	const today: Date = new Date();
	const weekStart: Date = startOfWeek(today, { weekStartsOn: 1 });
	const weekdays: Date[] = Array.from({ length: 5 }, (_, index) => addDays(weekStart, index));

	const formattedDays = weekdays.map((date) => ({
		name: format(date, 'EEEE'),
		date: Number(format(date, 'd')),
		current: isSameDay(date, today),
	}));

	// Ghosts for the hovered or focused search result, unless it is already on the calendar.
	// Each ghost is the block the course would get once added (same card, same color), drawn
	// translucent. Their lanes are worked out together with the calendar's blocks below.
	const ghostEvents = useMemo((): CalendarEvent[] => {
		const showPreview =
			previewCourse !== null &&
			previewCourse.guid.slice(0, 4) === termFilter &&
			!termEvents.some((event) => event.course.guid === previewCourse.guid);
		if (!showPreview) {
			return [];
		}

		const meetings = searchCourseMeetings(previewCourse).filter(
			(meeting) => minutesToGridRow(meeting.start) >= GRID_HEADER_ROWS
		);
		// Once added, a section type with several scheduled options starts unpicked, so those
		// ghosts are striped the same way; a type with one option is the solid card
		const sectionsByCode = new Map(
			(previewCourse.sections ?? []).map((section) => [section.class_section, section])
		);
		const scheduledByType = new Map<string, Set<string>>();
		for (const meeting of meetings) {
			const type = sectionsByCode.get(meeting.sectionCode)?.class_type ?? '';
			scheduledByType.set(type, (scheduledByType.get(type) ?? new Set()).add(meeting.sectionCode));
		}
		const stripedTypes = new Set(
			Array.from(scheduledByType)
				.filter(([, codes]) => codes.size > 1)
				.map(([type]) => type)
		);
		// The course's own color, the same as on its search card and once added
		const colorSlot = preferredSlot(courseCode(previewCourse));

		// A cancelled section is not added, so it gets no ghost (the stripes above still count it)
		const added = meetings.filter(
			(meeting) => !isCancelledSection(sectionsByCode.get(meeting.sectionCode) ?? {})
		);
		return added.map((meeting): CalendarEvent => {
			const section = sectionsByCode.get(meeting.sectionCode);
			return {
				key: meeting.id,
				course: previewCourse,
				section: {
					id: section?.id ?? 0,
					class_section: meeting.sectionCode,
					class_type: section?.class_type ?? '',
				} as CalendarEvent['section'],
				startTime: formatMinutes12h(meeting.start),
				endTime: formatMinutes12h(meeting.end),
				startColumnIndex: meeting.day,
				startRowIndex: minutesToGridRow(meeting.start),
				endRowIndex: clampGridRow(minutesToGridRow(meeting.end)),
				striped: stripedTypes.has(section?.class_type ?? ''),
				colorSlot,
				isActive: true,
				needsChoice: false,
				isChosen: false,
			};
		});
	}, [previewCourse, termFilter, termEvents]);

	// Overlapping blocks share their time slot side by side in equal lanes; that is how
	// conflicts show on the grid. Lanes depend only on the blocks (start time, course code,
	// section), never on the order courses were added. Ghosts join the same layout, after
	// the calendar's own blocks, so hovering a clashing course visibly squeezes the slot.
	const { events, previewEvents } = useMemo(() => {
		// A cancelled section is no option and does not meet: not drawn
		const visible = termEvents.filter(
			(event) => event.isActive && isEventValid(event) && !isCancelledSection(event.section)
		);
		const striped = stripedEventKeys(termEvents);
		// A type with no choice (fewer than two real options among all its sections, picked or
		// not) is drawn and treated as fixed: no press state, and a click changes nothing
		const { singleOption } = categoryChoiceState(termEvents);
		const sortKey = (event: CalendarEvent) =>
			`${event.course.department_code} ${String(event.course.catalog_number).padStart(4, '0')} ${event.section.class_section}`;

		const toItem = (event: CalendarEvent, priority?: number) => ({
			key: event.key,
			day: event.startColumnIndex,
			startRow: event.startRowIndex,
			endRow: event.endRowIndex,
			sortKey: sortKey(event),
			priority,
		});
		const realBlocks = visible.map((event) => toItem(event));
		// Shared-slot state comes from real blocks only; ghosts just squeeze lanes
		const shared = sharedSlotKeys(realBlocks);
		const layoutItems = [...realBlocks, ...ghostEvents.map((event) => toItem(event, 1))];
		const slots = layoutColumns(layoutItems);
		const slotKeys = layoutClusterKeys(layoutItems);
		const place = (event: CalendarEvent): CalendarEvent => {
			const slot = slots.get(event.key) ?? { width: 1, offsetLeft: 0 };
			return {
				...event,
				width: slot.width,
				offsetLeft: slot.offsetLeft,
				slotKey: slotKeys.get(event.key),
			};
		};

		const eventsByCourse = new Map<string, CalendarEvent[]>();
		for (const event of termEvents) {
			const list = eventsByCourse.get(event.course.guid) ?? [];
			list.push(event);
			eventsByCourse.set(event.course.guid, list);
		}

		const laidOut: CalendarEvent[] = visible.map((event) => {
			const placed = place(event);
			const sharesSlot = shared.has(event.key);
			const needsChoice = event.needsChoice && !singleOption.has(categoryKey(event));
			return {
				...placed,
				needsChoice,
				striped: striped.has(event.key),
				colorSlot: courseSlots.get(event.course.guid),
				// Not drawn; read out in the block's accessible name
				conflictLabels: uniqueLabels(conflicts.get(event.key) ?? []),
				// Every block: its own details on hover/focus above it (readable however narrow)
				detailLabel: blockDetailLabel(
					event,
					eventsByCourse.get(event.course.guid) ?? [],
					courseCode(event.course),
					meetingRoom(event)
				),
				chosenInSharedSlot: sharesSlot && needsChoice && event.isChosen,
			};
		});

		// DOM order is the keyboard Tab order: Monday to Friday, then by time, then left to right
		laidOut.sort(
			(a, b) =>
				a.startColumnIndex - b.startColumnIndex ||
				a.startRowIndex - b.startRowIndex ||
				(a.offsetLeft ?? 0) - (b.offsetLeft ?? 0)
		);

		return { events: laidOut, previewEvents: ghostEvents.map(place) };
	}, [termEvents, conflicts, ghostEvents, courseSlots]);

	useEffect(() => {
		useModalStore.getState().setCurrentPage('calendar');
	}, []);

	return (
		<>
			{/* The zoom control lives at the right of the page's top row (page.tsx slot) */}
			{zoomTarget &&
				createPortal(<CalendarZoomControl zoom={zoom} onChange={setZoom} />, zoomTarget)}
			{/* The selected calendar tab's panel (CalendarTabs gives each tab its id) */}
			<div
				ref={zoomBoxRef}
				className='calendar-zoom relative'
				style={zoomStyle}
				role='tabpanel'
				aria-labelledby={activeCalendarId ? `cal-tab-${activeCalendarId}` : undefined}
			>
				<CalendarBody
					calendarRef={calendarElementRef}
					days={formattedDays.map((day) => day.name)}
					startHour={START_HOUR}
					endHour={END_HOUR}
					events={events}
					previewEvents={previewEvents}
					// Down to 0.1px: rounding to whole px could make a long block's text 1-2px taller
					// than the block (rotated text runs along the height)
					hourPx={hourPx === null ? null : Math.floor(hourPx * 10) / 10}
					// Ignore a highlight for a course that is not on this calendar (e.g. just removed)
					highlightedCourseGuid={
						events.some((event) => event.course.guid === highlightedCourseGuid)
							? highlightedCourseGuid
							: null
					}
					onEventClick={activateSection}
				/>
				{showLoading && (
					<div className='absolute inset-0 z-20 flex items-center justify-center bg-white/70'>
						<CircularProgress size={35} sx={{ color: '#9e9e9e' }} />
					</div>
				)}
			</div>
		</>
	);
};
