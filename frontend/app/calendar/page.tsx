'use client';

import type { FC, KeyboardEvent } from 'react';
import { useEffect, useState, useMemo, useCallback, useRef } from 'react';

import { ChevronLeftIcon, ChevronRightIcon } from '@heroicons/react/20/solid';
import CircularProgress from '@mui/material/CircularProgress';

import { Calendar } from '@/app/calendar/Calendar';
import { CalendarSearch } from '@/app/calendar/CalendarSearch';
import { SkeletonApp } from '@/components/SkeletonApp';
import {
	bulkAddCalendarEventsToCalendar,
	createCalendar,
	getCalendars,
} from '@/services/calendarService';
import { DEFAULT_CALENDAR_NAME } from '@/store/calendarSlice';
import { useFilterStore } from '@/store/filterSlice';
import UserState from '@/store/userSlice';
import type { CalendarEvent } from '@/types';
import { abbreviateTerm, terms } from '@/utils/terms';
import '@/app/calendar/Calendar.css';

const MIGRATION_COMPLETE_KEY = 'calendar-migration-complete-v2';

const CalendarUI: FC = () => {
	// Initialize tab 3 to be highlighted on page load
	const [currentPage, setCurrentPage] = useState(3);
	const [migrationComplete, setMigrationComplete] = useState(false);
	// Top-row slot that CalendarSearch portals the calendar tabs into
	const [tabsSlot, setTabsSlot] = useState<HTMLDivElement | null>(null);
	// The spot at the right of the top row where Calendar puts its zoom control
	const [zoomSlot, setZoomSlot] = useState<HTMLDivElement | null>(null);
	const userProfile = UserState((state) => state.profile);
	const { termFilter, setTermFilter } = useFilterStore((state) => state);
	const semesterList = useMemo(() => Object.keys(terms).reverse(), []);
	const semestersPerPage = 5;
	const totalPages = Math.ceil(semesterList.length / semestersPerPage);

	// Default to the current term on first render. This runs long before the
	// migration gate opens, so CalendarSearch always mounts with a term already set.
	useEffect(() => {
		setTermFilter(Object.values(terms)[0] ?? '');
	}, [setTermFilter]);

	// The ‹ › arrows only scroll the row of terms; the selected term changes on a click (or the
	// arrow keys inside the row), never from the arrows
	const handlePageChange = (page: number) => {
		if (page >= 1 && page <= totalPages) {
			setCurrentPage(page);
		}
	};

	// An arrow that a click disables would drop focus to the page: focus then moves into the row
	// of terms (its tab stop: the selected term, else the first one shown), once the new page is
	// drawn. Not to the other arrow, where the next Enter would scroll back the other way.
	const semesterTrack = useRef<HTMLDivElement>(null);
	const focusTrackAfterPage = useRef(false);
	useEffect(() => {
		if (focusTrackAfterPage.current) {
			semesterTrack.current
				?.querySelector<HTMLButtonElement>('[role="radio"][tabindex="0"]')
				?.focus();
		}
		focusTrackAfterPage.current = false;
	}, [currentPage]);
	const pageFromArrow = (page: number) => {
		focusTrackAfterPage.current = page === 1 || page === totalPages;
		handlePageChange(page);
	};

	const createUserCalendarData = useCallback(
		async (sem: number, calendarEvents: CalendarEvent[]) => {
			try {
				// Check if calendar already exists in DB
				const calendarsInDB = await getCalendars(sem);
				if (calendarsInDB && calendarsInDB.length > 0) {
					return { migrated: false, term: sem, error: false };
				}

				// Create a new calendar and migrate events
				const newCalendar = await createCalendar(DEFAULT_CALENDAR_NAME, sem);
				if (!newCalendar) {
					console.error('Failed to create calendar for term', sem);
					return { migrated: false, term: sem, error: true };
				}

				await bulkAddCalendarEventsToCalendar(newCalendar.name, sem, calendarEvents);

				return { migrated: true, term: sem, error: false };
			} catch (error) {
				console.error('Error creating calendar:', error);
				return { migrated: false, term: sem, error: true };
			}
		},
		[]
	);

	// Migration: Run once on mount to migrate localStorage data to DB
	useEffect(() => {
		// Skip migration if already completed previously
		if (localStorage.getItem(MIGRATION_COMPLETE_KEY) === 'true') {
			setMigrationComplete(true);
			return;
		}

		async function migrateCalendars() {
			// Parse localStorage once upfront
			const raw = localStorage.getItem('calendar-store');
			if (!raw) {
				localStorage.setItem(MIGRATION_COMPLETE_KEY, 'true');
				setMigrationComplete(true);
				return;
			}

			const parsed = JSON.parse(raw);
			const selectedCourses = parsed?.state?.selectedCourses || {};

			// Filter to only terms that have data, skipping unnecessary DB calls
			const termIDs = Object.values(terms);
			const termsWithData = termIDs
				.map((sem) => ({
					sem: parseInt(sem),
					events: selectedCourses[sem] || [],
				}))
				.filter(({ events }) => events.length > 0);

			if (termsWithData.length === 0) {
				localStorage.setItem(MIGRATION_COMPLETE_KEY, 'true');
				setMigrationComplete(true);
				return;
			}

			const results = await Promise.all(
				termsWithData.map(({ sem, events }) => createUserCalendarData(sem, events))
			);

			// Check if any migrations occurred without errors
			const hasErrors = results.some((r) => r.error);
			if (!hasErrors) {
				// Mark migration as complete to avoid re-running
				localStorage.setItem(MIGRATION_COMPLETE_KEY, 'true');
			}

			setMigrationComplete(true);
		}

		migrateCalendars().catch((err) => {
			console.error('Error creating user calendars:', err);
			setMigrationComplete(true); // Allow app to proceed even on error
		});
	}, [createUserCalendarData]);

	const startIndex = (currentPage - 1) * semestersPerPage;
	const endIndex = startIndex + semestersPerPage;
	const displayedSemesters = semesterList.slice(startIndex, endIndex);

	// Semesters: a segmented control (one radio per term, abbreviated: "S27"); the ‹ › buttons
	// show earlier or later terms without selecting one. Arrow keys move the selection, as in
	// any radio group.
	const selectedIndex = displayedSemesters.findIndex((semester) => termFilter === terms[semester]);
	const onSemesterKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
		const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
		if (!step || displayedSemesters.length === 0) {
			return;
		}
		event.preventDefault();
		const count = displayedSemesters.length;
		const index = (Math.max(selectedIndex, 0) + step + count) % count;
		setTermFilter(terms[displayedSemesters[index]] ?? '');
		event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]')[index]?.focus();
	};
	const semesterSwitcher = (
		<nav className='sem-switch' aria-label='Semester'>
			<button
				type='button'
				className='sem-switch__arrow'
				onClick={() => pageFromArrow(currentPage - 1)}
				disabled={currentPage === 1}
				aria-label='Earlier semesters'
				title='Earlier semesters'
			>
				<ChevronLeftIcon className='h-4 w-4' aria-hidden='true' />
			</button>
			<div
				ref={semesterTrack}
				role='radiogroup'
				aria-label='Semester'
				className='sem-switch__track'
				onKeyDown={onSemesterKeyDown}
			>
				{displayedSemesters.map((semester, index) => {
					const selected = index === selectedIndex;
					return (
						<button
							key={semester}
							type='button'
							role='radio'
							aria-checked={selected}
							aria-label={semester}
							tabIndex={selected || (selectedIndex < 0 && index === 0) ? 0 : -1}
							className='sem-switch__segment'
							onClick={() => setTermFilter(terms[semester] ?? '')}
							title={semester}
						>
							{abbreviateTerm(semester)}
						</button>
					);
				})}
			</div>
			<button
				type='button'
				className='sem-switch__arrow'
				onClick={() => pageFromArrow(currentPage + 1)}
				disabled={currentPage === totalPages}
				aria-label='Later semesters'
				title='Later semesters'
			>
				<ChevronRightIcon className='h-4 w-4' aria-hidden='true' />
			</button>
		</nav>
	);

	return (
		<>
			<main id='main' className='calendar-page flex flex-grow flex-col pt-2'>
				<h1 className='sr-only'>Course Planner</h1>
				{!migrationComplete && (
					<div className='flex w-full items-center justify-center pt-24'>
						<CircularProgress size={35} sx={{ color: '#9e9e9e' }} />
					</div>
				)}
				{migrationComplete && (
					<>
						{/* Top row: the calendar tabs from the page's left edge (level with the sidebar)
						    across the full width, the zoom control at the far right. The semesters
						    sit at the sidebar's top, level with the calendar grid. CalendarSearch and
						    Calendar render into the slots. */}
						<div className='calendar-top-row'>
							<div className='calendar-top-row__main'>
								<div ref={setTabsSlot} className='calendar-top-row__tabs' />
								<div ref={setZoomSlot} className='calendar-top-row__zoom' />
							</div>
						</div>
						{/* calendar-body: stacks the grid over the sidebar on phones (Calendar.css) */}
						<div className='calendar-body flex justify-center'>
							{/* One fluid sidebar width for every panel in it; the calendar takes the
							    rest */}
							<div className='calendar-sidebar'>
								{/* Slim semester bar, top-aligned with the calendar grid */}
								<div className='calendar-semester-bar'>{semesterSwitcher}</div>
								<CalendarSearch tabsTarget={tabsSlot} />
							</div>
							<div className='margin min-w-0 flex-1 pr-2'>
								{userProfile && userProfile.netId !== '' ? (
									<Calendar zoomTarget={zoomSlot} />
								) : (
									<SkeletonApp />
								)}
							</div>
						</div>
					</>
				)}
			</main>
		</>
	);
};

export default CalendarUI;
