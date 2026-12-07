import type { ChangeEvent, CompositionEvent, FC, KeyboardEvent } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
	AdjustmentsHorizontalIcon,
	ArrowUpTrayIcon,
	MagnifyingGlassIcon,
} from '@heroicons/react/24/outline';
import {
	Autocomplete,
	AutocompleteOption,
	Button,
	Checkbox,
	FormLabel,
	ListItemContent,
	Snackbar,
} from '@mui/joy';
import Alert from '@mui/material/Alert';
import { createPortal } from 'react-dom';
import { LRUCache } from 'typescript-lru-cache';
import { useShallow } from 'zustand/react/shallow';

import { FilterPanel, Modal } from '@/components/Modal';
import { TimeDayFilter } from '@/components/TimeDayFilter/TimeDayFilter';
import { Button as SlateButton } from '@/components/ui/button';
import {
	getCalendars,
	createCalendar,
	deleteCalendar,
	renameCalendar,
	duplicateCalendar,
} from '@/services/calendarService';
import {
	RequestError,
	SESSION_EXPIRED_MESSAGE,
	classifyFailure,
	failureFromResponse,
	failureMessage,
	isFailedResponse,
	loginUrl,
	takeLastFailure,
} from '@/services/requestFailure';
import useCalendarStore, {
	DEFAULT_CALENDAR_NAME,
	useCommittedScheduleSignature,
	useTermCommittedMeetings,
	useTermEvents,
	whenWritesDone,
} from '@/store/calendarSlice';
import { useFilterStore } from '@/store/filterSlice';
import { useJustAddedStore } from '@/store/justAddedSlice';
import { useSortStore } from '@/store/sortSlice';
import useUserSlice from '@/store/userSlice';
import type { Course, Filter } from '@/types';
import { readAccountItem, writeAccountItem } from '@/utils/accountStorage';
import { announce } from '@/utils/announce';
import {
	CALENDAR_NAME_MAX,
	calendarNameLength,
	checkCalendarName,
	getUniqueCopyName,
	limitCalendarName,
} from '@/utils/calendarName';
import { distributionAreas } from '@/utils/distributionAreas';
import { calendarExportFilename } from '@/utils/exportFilename';
import {
	describeExport,
	describeNoMeetingTimes,
	describeSkippedCourses,
	selectConfirmedSections,
} from '@/utils/exportSelection';
import { grading } from '@/utils/grading';
import { levels } from '@/utils/levels';
import {
	EMPTY_TIME_DAY_FILTER,
	isTimeDayFilterActive,
	scheduleFilterQuery,
	timeRangeError,
	type TimeDayFilterValue,
} from '@/utils/scheduleFilters';
import {
	totalWithoutAdded,
	withoutAddedCourses,
	withoutClashingCourses,
} from '@/utils/searchResults';
import { type SortOrder, sortQuery } from '@/utils/sortCourses';
import { termsInverse } from '@/utils/terms';

import { CalendarScheduleFilterBar, type SearchResultMeta } from './CalendarScheduleFilterBar';
import CalendarSearchResults, { VIRTUALIZE_AFTER } from './CalendarSearchResults';
import { CalendarTabs } from './CalendarTabs';
import { RecentSearchesMenu, useRecentSearchesMenu } from './RecentSearchesMenu';
import { SelectedCourses } from './SelectedCourses';

import './CalendarSearch.css';

interface TermMap {
	[key: string]: string;
}

interface Schedule {
	id: string;
	name: string;
}

function buildQuery(searchQuery: string, filter: Filter, sortOrder: SortOrder): string {
	// include_sections: meeting times for the hover preview and pre-add conflict check
	let queryString = `course=${encodeURIComponent(searchQuery)}&include_sections=true`;
	queryString += sortQuery(sortOrder);

	if (filter.termFilter) {
		queryString += `&term=${encodeURIComponent(filter.termFilter)}`;
	}
	if (filter.distributionFilters.length > 0) {
		queryString += `&distribution=${filter.distributionFilters.map(encodeURIComponent).join(',')}`;
	}
	if (filter.levelFilter.length > 0) {
		queryString += `&level=${filter.levelFilter.map(encodeURIComponent).join(',')}`;
	}
	if (filter.gradingFilter.length > 0) {
		queryString += `&grading=${filter.gradingFilter.map(encodeURIComponent).join(',')}`;
	}
	queryString += scheduleFilterQuery(filter.timeDayFilter ?? EMPTY_TIME_DAY_FILTER, {
		noConflictWith: filter.noConflictWith,
	});

	return queryString;
}

function focusSearchBox() {
	document.querySelector<HTMLElement>('input[placeholder="Search courses"]')?.focus();
}

// After a calendar is deleted or duplicated, keyboard focus goes to the selected tab (after the
// dialog has closed and handed focus back), not to the page body
function focusSelectedTab() {
	requestAnimationFrame(() =>
		document.querySelector<HTMLElement>('.cal-tabs [role="tab"][aria-selected="true"]')?.focus()
	);
}

const SEARCH_FAILED = 'Search failed. Please try again.';

// The search text, kept for this visit (not across reloads): leaving the planner and coming
// back shows the same search
let sessionQuery = '';

// Keyboard activations of Undo this soon after a keyboard remove are the same key held down
const HELD_KEY_GUARD_MS = 500;
const searchCache = new LRUCache<string, Course[]>({
	maxSize: 50,
	entryExpirationTimeInMS: 1000 * 60 * 60 * 24,
});

function invert(obj: TermMap): TermMap {
	return Object.fromEntries(Object.entries(obj).map(([key, value]) => [value, key]));
}

// The calendar last opened for each term, per signed-in account and by id (a rename keeps
// it), so a reload reopens it (falls back to the first)
const activeCalendarKey = (term: string) => `hoagieplan.activeCalendarId.${term}`;

function findRememberedCalendar(list: Schedule[], term: string): Schedule | undefined {
	const id = readAccountItem(activeCalendarKey(term), null);
	return id === null ? undefined : list.find((c) => c.id === id);
}

function rememberActiveCalendar(term: string, id: string) {
	writeAccountItem(activeCalendarKey(term), id);
}

// The typed name, cut to the limit. While an input method (Japanese, Chinese…) is still
// composing, the text is not final: the cut waits for compositionend (nameAfterComposition).
const typedCalendarName = (e: ChangeEvent<HTMLInputElement>) =>
	(e.nativeEvent as InputEvent).isComposing ? e.target.value : limitCalendarName(e.target.value);
const nameAfterComposition = (e: CompositionEvent<HTMLInputElement>) =>
	limitCalendarName(e.currentTarget.value);

// Live name counter (CALENDAR_NAME_MAX at most, in characters as the server counts them: an emoji
// is one) and the reason a name can't be used
// Typing past the limit is cut off (limitCalendarName), so say why once the counter is full
const CalendarNameHint: FC<{ name: string; error: string | null }> = ({ name, error }) => (
	<div id='calendar-name-hint' className='-mt-2 flex justify-between gap-2 px-3 text-xs'>
		<span className={error ? 'text-red-700' : 'text-gray-600'} aria-live='polite'>
			{name.length > 0
				? (error ??
					(calendarNameLength(name) >= CALENDAR_NAME_MAX
						? `${CALENDAR_NAME_MAX} characters max`
						: ''))
				: ''}
		</span>
		<span className='tabular-nums text-gray-500'>
			{calendarNameLength(name.trim())}/{CALENDAR_NAME_MAX}
		</span>
	</div>
);

type DialogFailure = { message: string; sessionExpired: boolean };

// An expired login or no connection, said inside the Create / Edit dialog: the page's alert
// strip is under the dialog's backdrop
const DialogFailureNote: FC<{ failure: DialogFailure | null }> = ({ failure }) =>
	failure ? (
		<p
			role='alert'
			className='m-0 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900'
		>
			{failure.message}{' '}
			{failure.sessionExpired && (
				<a href={loginUrl()} className='font-semibold text-red-900 underline'>
					Log in
				</a>
			)}
		</p>
	) : null;

interface CalendarSearchProps {
	// Where the calendar tabs go (above the semester row); not rendered until it exists
	tabsTarget?: HTMLElement | null;
}

export const CalendarSearch: FC<CalendarSearchProps> = ({ tabsTarget = null }) => {
	const [isClient, setIsClient] = useState<boolean>(false);

	useEffect(() => {
		setIsClient(true);
	}, []);

	// Result of the last export attempt: neutral guidance, success, or a real failure
	const [exportNotice, setExportNotice] = useState<{
		severity: 'info' | 'success' | 'error';
		message: string;
	} | null>(null);
	const [actionError, setActionError] = useState<string | null>(null);
	// The last search failed: said in the count line (with Try again) until the next search,
	// after the toast has gone
	const [searchFailed, setSearchFailed] = useState(false);
	// Deleting a calendar asks first ("This can't be undone")
	const [confirmingDelete, setConfirmingDelete] = useState(false);
	const deleteButtonRef = useRef<HTMLButtonElement>(null);
	// Keep it, Esc or a failed delete: focus back on Delete, not the page body (it is inert
	// until the confirm has gone)
	const closeDeleteConfirm = () => {
		setConfirmingDelete(false);
		requestAnimationFrame(() => deleteButtonRef.current?.focus());
	};
	// Bumped by the alert's retry after the calendar list failed to load
	const [calendarsAttempt, setCalendarsAttempt] = useState(0);
	const undo = useCalendarStore((state) => state.undo);
	const clearUndo = useCalendarStore((state) => state.clearUndo);
	// "Removed COS 226" goes through the shared polite announcer (it also replaces a stale
	// "Added COS 226" there); the snackbar itself is not a live region, so it is not read twice
	useEffect(() => {
		if (undo) {
			announce(undo.message);
		}
	}, [undo]);
	// Leaving the page drops the offer: otherwise coming back to /calendar would mount with the
	// old undo and say "Removed COS 226" again
	useEffect(() => clearUndo, [clearUndo]);
	const [dialogFailure, setDialogFailure] = useState<DialogFailure | null>(null);
	// A failed calendar action (always run from the Create / Edit dialog): an expired login or
	// no connection is said inside the open dialog (with "Log in" when needed), not also in the
	// page's alert strip behind it; other failures keep their specific message here. Only a 400
	// means the name is taken (not a server error).
	const reportActionFailure = (action: string, message: string, nameTakenMessage?: string) => {
		const failure = takeLastFailure();
		if (failure?.sessionExpired || failure?.status === null) {
			setDialogFailure({
				message: failureMessage(action, failure),
				sessionExpired: failure.sessionExpired,
			});
			return;
		}
		setDialogFailure(null);
		setActionError(failure?.status === 400 && nameTakenMessage ? nameTakenMessage : message);
	};
	// A calendar action worked, so the login does too: an "expired" alert is stale now
	const reportActionSuccess = () => {
		setDialogFailure(null);
		if (useCalendarStore.getState().saveError?.sessionExpired) {
			useCalendarStore.getState().setSaveError(null);
		}
	};
	const [localDistributionFilters, setLocalDistributionFilters] = useState<string[]>([]);
	const [localGradingFilter, setLocalGradingFilter] = useState<string[]>([]);
	const [localLevelFilter, setLocalLevelFilter] = useState<string[]>([]);
	const [localTimeDayFilter, setLocalTimeDayFilter] =
		useState<TimeDayFilterValue>(EMPTY_TIME_DAY_FILTER);
	const [resultMeta, setResultMeta] = useState<SearchResultMeta | null>(null);
	// Only the newest search may write results, so slow responses can't overwrite fresh ones
	const searchSeqRef = useRef(0);
	// Bumped by Enter or "Try again" to re-run the same search (an unchanged query never would)
	const [searchAttempt, setSearchAttempt] = useState(0);
	const retrySearch = useCallback(() => setSearchAttempt((attempt) => attempt + 1), []);
	// The filters of the latest search, for the cache key of a recent-search click
	const lastFilterRef = useRef<Filter | null>(null);

	// Input value for the search box, updated immediately on user input
	const [inputValue, setInputValue] = useState<string>(() => sessionQuery);
	// Query used for triggering searches, updated after debounce
	const [query, setQuery] = useState<string>(() => sessionQuery);
	useEffect(() => {
		sessionQuery = query;
	}, [query]);
	const [showCreateModal, setShowCreateModal] = useState(false);
	const [schedules, setSchedules] = useState<Schedule[]>([]);
	const [newScheduleName, setNewScheduleName] = useState('');
	// 32 characters at most, trimmed, not empty (create and rename)
	const nameCheck = checkCalendarName(newScheduleName);
	const [showEditModal, setShowEditModal] = useState(false);
	const [editingSchedule, setEditingSchedule] = useState<Schedule | null>(null);
	// Another calendar of this term already has the name (checked here before asking the server)
	const nameTaken =
		nameCheck.ok &&
		schedules.some(
			(s) => s.name === nameCheck.name && !(showEditModal && s.id === editingSchedule?.id)
		);
	const nameOk = nameCheck.ok && !nameTaken;
	const nameError = nameTaken
		? `You already have a calendar named "${nameCheck.name}".`
		: (nameCheck.error ?? null);
	const [activeScheduleId, setActiveScheduleId] = useState<string | null>(null);
	// Term the active calendar belongs to, so a term switch never filters against the old one
	const [activeScheduleTerm, setActiveScheduleTerm] = useState<string | null>(null);
	const [scheduleActionPending, setScheduleActionPending] = useState(false);
	// Mirrors scheduleActionPending synchronously so a second click lands in the same
	// tick, before React has re-rendered the buttons as disabled, is still blocked
	const scheduleActionPendingRef = useRef(false);
	const timerRef = useRef<number>(undefined);
	// useShallow: a new object each call would re-render the search panel on every store
	// change (e.g. each hover of a calendar block)
	const {
		setActiveCalendarName,
		setCalendarSearchResults,
		calendarSearchResults,
		addRecentSearch,
		recentSearches,
		setLoading,
		loadCourses,
		clearRecentSearches,
	} = useCalendarStore(
		useShallow((state) => ({
			setActiveCalendarName: state.setActiveCalendarName,
			setCalendarSearchResults: state.setCalendarSearchResults,
			calendarSearchResults: state.calendarSearchResults,
			addRecentSearch: state.addRecentSearch,
			clearRecentSearches: state.clearRecentSearches,
			recentSearches: state.recentSearches,
			setLoading: state.setLoading,
			loadCourses: state.loadCourses,
		}))
	);
	// The signed-in account's recent searches saved in this browser, read after mount (none in
	// the server render) and again if the account changes
	const netId = useUserSlice((state) => state.profile.netId);
	useEffect(() => {
		useCalendarStore.getState().loadRecentSearches();
	}, [netId]);

	const {
		termFilter,
		distributionFilters,
		levelFilter,
		gradingFilter,
		timeDayFilter,
		fitsScheduleFilter,
		showPopup,
		setDistributionFilters,
		setLevelFilter,
		setGradingFilter,
		setTimeDayFilter,
		setShowPopup,
	} = useFilterStore();

	const scheduleSignature = useCommittedScheduleSignature(termFilter, fitsScheduleFilter);
	const sortOrder = useSortStore((state) => state.sortOrder);

	// How many of the settings dialog's filters are on (said on its button, not by color only)
	const settingsFilterCount = [
		distributionFilters.length > 0,
		levelFilter.length > 0,
		gradingFilter.length > 0,
		isTimeDayFilterActive(timeDayFilter),
	].filter(Boolean).length;

	const areFiltersActive = () => {
		return (
			distributionFilters.length > 0 ||
			levelFilter.length > 0 ||
			gradingFilter.length > 0 ||
			isTimeDayFilterActive(timeDayFilter) ||
			fitsScheduleFilter
		);
	};

	const search = useCallback(
		async (searchQuery: string, filter: Filter, sortOrder: SortOrder): Promise<void> => {
			const seq = ++searchSeqRef.current;
			lastFilterRef.current = filter;
			// With no text and no schedule filter there is nothing to ask the server
			const scheduleActive =
				isTimeDayFilterActive(filter.timeDayFilter ?? EMPTY_TIME_DAY_FILTER) ||
				Boolean(filter.noConflictWith);
			setSearchFailed(false);
			if (!searchQuery.trim() && !scheduleActive) {
				setCalendarSearchResults([]);
				setResultMeta(null);
				// A search this one replaced will not clear "Searching…" (its answer is dropped)
				setLoading(false);
				return;
			}
			setLoading(true);
			try {
				// The fit filter reads the saved calendar: let this calendar's queued saves (an add
				// still in flight) land first
				if (filter.noConflictWith) {
					await whenWritesDone(useCalendarStore.getState().activeCalendarId);
					if (seq !== searchSeqRef.current) {
						return;
					}
				}
				let response = await fetch(
					`/api/hoagie/search?${buildQuery(searchQuery, filter, sortOrder)}`
				);
				let fitCheckFailed = false;
				// The calendar may be gone or not loaded yet: show unfiltered results, not an error
				if (
					filter.noConflictWith &&
					(response.status === 404 || response.status === 400) &&
					seq === searchSeqRef.current
				) {
					const unfiltered = { ...filter, noConflictWith: null };
					fitCheckFailed = true;
					response = await fetch(
						`/api/hoagie/search?${buildQuery(searchQuery, unfiltered, sortOrder)}`
					);
				}

				// Also a login redirect (200 HTML), caught before reading it as JSON
				if (isFailedResponse(response)) {
					throw new RequestError(failureFromResponse(response));
				}

				const data: { courses: Course[]; truncated?: boolean; total?: number } =
					await response.json();
				if (seq !== searchSeqRef.current) {
					return;
				}
				// A search works again: an earlier search failure is no longer news
				if (useCalendarStore.getState().saveError?.fromSearch) {
					useCalendarStore.getState().setSaveError(null);
				}
				setActionError((shown) => (shown === SEARCH_FAILED ? null : shown));
				setCalendarSearchResults(data.courses);
				setResultMeta({
					count: data.courses.length,
					truncated: data.truncated,
					total: data.total,
					fitCheckFailed,
				});
				if (data.courses.length > 0 && searchQuery) {
					addRecentSearch(searchQuery);
					// Keyed by the whole request (text, term, every filter, sort). Fit filters depend
					// on the calendar's contents, so those answers aren't cached
					if (!scheduleActive) {
						searchCache.set(buildQuery(searchQuery, filter, sortOrder), data.courses);
					}
				}
			} catch (error) {
				if (seq === searchSeqRef.current) {
					// Never leave the previous search's results under a failed one
					setCalendarSearchResults([]);
					setResultMeta(null);
					const failure = error instanceof RequestError ? error.failure : classifyFailure(null);
					// An expired login or no connection: the page's alert strip (with Log in)
					if (failure.sessionExpired || failure.status === null) {
						useCalendarStore.getState().setSaveError({
							message: failureMessage('search', failure),
							sessionExpired: failure.sessionExpired,
							fromSearch: true,
							retry: retrySearch,
						});
					} else {
						setActionError(SEARCH_FAILED);
						setSearchFailed(true);
					}
				}
			} finally {
				if (seq === searchSeqRef.current) {
					setLoading(false);
				}
			}
		},
		[setLoading, setCalendarSearchResults, addRecentSearch, retrySearch]
	);

	// Distribution, level and grading filters are kept across reloads (filterSlice persists
	// them); the time/day and fits-schedule filters start empty on each page load, as decided
	// for PLAN-12, because filterSlice does not persist them.

	// The fit filter's calendar, by id (names are only unique per term), once this term's calendar
	// is active; with its committed sections, so a change to them searches again. Strings, so the
	// search below runs once per real change, not on every id or term update in between.
	const calendarActive = activeScheduleId !== null && activeScheduleTerm === termFilter;
	const noConflictWith =
		fitsScheduleFilter && calendarActive && scheduleSignature ? `id:${activeScheduleId}` : null;
	const fitKey = noConflictWith ? `${noConflictWith}|${scheduleSignature}` : null;
	// With the fit filter on, wait for the calendar to be active (a term or calendar switch)
	// rather than send an unfiltered search in between
	const waitForCalendar = fitsScheduleFilter && !calendarActive;

	useEffect(() => {
		if (waitForCalendar) {
			return;
		}
		const filters: Filter = {
			termFilter: useFilterStore.getState().termFilter,
			distributionFilters,
			levelFilter,
			gradingFilter,
			timeDayFilter,
			noConflictWith,
		};
		void search(query, filters, sortOrder);
		// fitKey: the calendar's committed sections changed
	}, [
		query,
		searchAttempt,
		sortOrder,
		distributionFilters,
		levelFilter,
		gradingFilter,
		timeDayFilter,
		noConflictWith,
		fitKey,
		waitForCalendar,
		search,
		termFilter,
	]);

	// The single place that switches the active calendar: UI tab, store name, and events.
	// Memoized so the term effect below can depend on it without re-running every render.
	const selectCalendar = useCallback(
		async (calendar: Schedule, term: string) => {
			setActiveScheduleId(calendar.id);
			setActiveScheduleTerm(term);
			useCalendarStore.getState().setActiveCalendarId(calendar.id);
			setActiveCalendarName(calendar.name);
			rememberActiveCalendar(term, calendar.id);
			await loadCourses(term);
		},
		[setActiveCalendarName, loadCourses]
	);

	// Load (or create) the calendars for the selected term, once the account is known: the
	// last-open calendar is stored per account, so reading it earlier finds nothing
	useEffect(() => {
		if (!termFilter || !netId) {
			return;
		}

		let cancelled = false;

		// Drop the previous term's calendars and search results right away so nothing can act
		// on them (a result's + would add to the old term's calendar)
		setSchedules([]);
		setCalendarSearchResults([]);
		setResultMeta(null);
		setActiveScheduleId(null);
		setActiveScheduleTerm(null);
		useCalendarStore.getState().setActiveCalendarId('');
		setActiveCalendarName('');

		const loadCalendars = async () => {
			let calendars = await getCalendars(Number(termFilter));
			if (cancelled) {
				return;
			}

			// No calendars for this term yet: create a default one
			if (calendars && calendars.length === 0) {
				const created = await createCalendar(DEFAULT_CALENDAR_NAME, Number(termFilter));
				if (cancelled) {
					return;
				}
				// If create failed (e.g. one already exists), refetch
				calendars = created ? [created] : await getCalendars(Number(termFilter));
				if (cancelled) {
					return;
				}
			}

			if (!calendars || calendars.length === 0) {
				// Said in the page's alert (with Retry, or Log in for an expired session), and
				// the grid stops showing a spinner
				const failure = takeLastFailure();
				useCalendarStore.setState({ loading: false, eventsLoading: false });
				useCalendarStore.getState().setSaveError({
					message: failureMessage('load your calendars', failure),
					sessionExpired: Boolean(failure?.sessionExpired),
					fromLoad: true,
					retry: () => setCalendarsAttempt((attempt) => attempt + 1),
				});
				return;
			}

			const list = calendars.map((c) => ({ id: String(c.id), name: c.name }));
			setSchedules(list);
			// Reopen the calendar last used for this term, if it still exists
			await selectCalendar(findRememberedCalendar(list, termFilter) ?? list[0], termFilter);
		};

		void loadCalendars();

		return () => {
			cancelled = true;
		};
	}, [
		termFilter,
		netId,
		calendarsAttempt,
		selectCalendar,
		setActiveCalendarName,
		setCalendarSearchResults,
	]);

	function retrieveCachedSearch(search: string) {
		// The debounce from clearing the box would otherwise fire after this and empty it again
		clearTimeout(timerRef.current);
		setInputValue(search);
		setQuery(search);
		addRecentSearch(search);
		const filter = lastFilterRef.current;
		const cached = filter
			? searchCache.get(buildQuery(search, filter, useSortStore.getState().sortOrder))
			: undefined;
		if (cached) {
			setCalendarSearchResults(cached);
		}
	}

	// Results leave out the courses already on the active calendar; removing one from
	// Selected Courses brings it back. The count says how many are shown.
	const termEvents = useTermEvents(termFilter);
	// A card just added with "+" stays in place for a moment, showing "Added" (stress3 M1)
	const heldCards = useJustAddedStore((state) => state.held);
	const unaddedResults = useMemo(
		() => withoutAddedCourses(calendarSearchResults, termEvents, heldCards),
		[calendarSearchResults, termEvents, heldCards]
	);
	const hiddenCount = calendarSearchResults.length - unaddedResults.length;
	// With "Fits my week" on, a result that the calendar's latest change makes clash goes at
	// once; the search that follows (debounced) stays the source of truth
	const committedMeetings = useTermCommittedMeetings(termFilter);
	const fitFilterOn = Boolean(noConflictWith) && !resultMeta?.fitCheckFailed;
	const shownResults = useMemo(
		() =>
			fitFilterOn ? withoutClashingCourses(unaddedResults, committedMeetings) : unaddedResults,
		[unaddedResults, committedMeetings, fitFilterOn]
	);
	const clashingCount = unaddedResults.length - shownResults.length;
	const coursesOnCalendar = useMemo(
		() => new Set(termEvents.map((event) => event.course.guid)).size,
		[termEvents]
	);
	const shownCount = resultMeta ? Math.max(0, resultMeta.count - hiddenCount - clashingCount) : 0;
	const shownMeta =
		resultMeta &&
		(hiddenCount > 0 || clashingCount > 0 || (resultMeta.truncated && coursesOnCalendar > 0))
			? {
					...resultMeta,
					// With Fits my week on, "0 courses" when every result is hidden (owner, Q6-B):
					// the calendar's own courses fit around themselves, so only the client hides them
					alreadyAdded: fitFilterOn ? 0 : hiddenCount,
					count: shownCount,
					// Only a text-free Fits my week search is sure to count every calendar course
					// (each fits around itself); otherwise take off just the ones this page hid
					total: totalWithoutAdded(
						resultMeta.total,
						shownCount,
						hiddenCount + clashingCount,
						fitFilterOn && !query.trim()
							? coursesOnCalendar + clashingCount
							: hiddenCount + clashingCount
					),
				}
			: resultMeta;

	// Recent searches: a dropdown when the empty search box has focus
	const recentMenu = useRecentSearchesMenu({
		searches: recentSearches,
		inputValue,
		onSelect: retrieveCachedSearch,
	});

	const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
		const value = event.target.value;
		setInputValue(value);
		if (timerRef.current) {
			clearTimeout(timerRef.current);
		}

		timerRef.current = window.setTimeout(() => {
			setQuery(value);
		}, 500);
	};

	// Enter searches now, and runs the same text again (a retry after a failed search)
	const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
		recentMenu.inputProps.onKeyDown(event);
		if (event.key !== 'Enter' || event.defaultPrevented) {
			return;
		}
		clearTimeout(timerRef.current);
		if (inputValue === query) {
			retrySearch();
		} else {
			setQuery(inputValue);
		}
	};

	const exportCalendar = async () => {
		// One message at a time: clear whatever an earlier attempt left on screen
		setExportNotice(null);
		setActionError(null);

		const term = useFilterStore.getState().termFilter;
		if (!term) {
			setExportNotice({
				severity: 'info',
				message: 'Please select a term before exporting your calendar.',
			});
			return;
		}

		const {
			eventsLoading,
			activeCalendarName,
			error: calendarError,
			getSelectedCourses,
		} = useCalendarStore.getState();

		// No active calendar name means the calendars of a newly selected term are still
		// being fetched; until then the stored events can belong to a calendar seen earlier.
		// While events are loading the list is empty. Exporting in either window would be wrong.
		if (eventsLoading || !activeCalendarName) {
			setExportNotice({
				severity: 'info',
				message: 'Your calendar is still loading. Please try again in a moment.',
			});
			return;
		}

		const events = getSelectedCourses(term);
		if (events.length === 0 && calendarError) {
			setExportNotice({
				severity: 'error',
				message: 'Your calendar could not be loaded. Please refresh and try again.',
			});
			return;
		}

		// Only confirmed sections are exported; a course with a section still to pick is skipped
		const selection = selectConfirmedSections(events);
		if (selection.sections.length === 0) {
			setExportNotice({
				severity: 'info',
				message:
					(selection.skipped.length > 0
						? `There is nothing to export yet: ${describeSkippedCourses(selection.skipped)}.`
						: 'There is nothing to export yet. Add a course with a meeting time to this calendar first.') +
					describeNoMeetingTimes(selection.noMeetingTimes),
			});
			return;
		}

		try {
			const response = await fetch(`/api/hoagie/export-calendar`, {
				method: 'POST',
				body: JSON.stringify({ term, class_sections: selection.sections }),
			});

			if (isFailedResponse(response)) {
				const failure = failureFromResponse(response);
				if (failure.sessionExpired) {
					// An expired login: the alert strip offers "Log in"
					useCalendarStore.getState().setSaveError({
						message: SESSION_EXPIRED_MESSAGE,
						sessionExpired: true,
					});
					return;
				}
				throw new Error(`Export failed: ${await response.text()}`);
			}

			const blob = await response.blob();
			const url = window.URL.createObjectURL(blob);
			const a = document.createElement('a');
			a.href = url;
			a.download = calendarExportFilename(termsInverse[term], activeCalendarName);
			document.body.appendChild(a);
			a.click();
			document.body.removeChild(a);
			window.URL.revokeObjectURL(url);

			setExportNotice(
				selection.skipped.length > 0 || selection.noMeetingTimes.length > 0
					? { severity: 'info', message: describeExport(selection) }
					: { severity: 'success', message: 'Successfully exported your calendar!' }
			);
		} catch (error) {
			// Show the failure; rethrowing from a click handler would leave the user with nothing
			console.error('Export failed:', error);
			setExportNotice({
				severity: 'error',
				message: 'Could not export your calendar. Please try again.',
			});
		}
	};

	const handleSave = useCallback(() => {
		// Same rule as the disabled Save button (Enter goes through here too)
		if (timeRangeError(localTimeDayFilter)) {
			return;
		}
		setDistributionFilters(localDistributionFilters);
		setLevelFilter(localLevelFilter);
		setGradingFilter(localGradingFilter);
		setTimeDayFilter(localTimeDayFilter);
		setShowPopup(false);
	}, [
		localDistributionFilters,
		localLevelFilter,
		localGradingFilter,
		localTimeDayFilter,
		setDistributionFilters,
		setLevelFilter,
		setGradingFilter,
		setTimeDayFilter,
		setShowPopup,
	]);

	const handleCancel = useCallback(() => {
		setLocalLevelFilter(useFilterStore.getState().levelFilter);
		setLocalGradingFilter(useFilterStore.getState().gradingFilter);
		setLocalDistributionFilters(useFilterStore.getState().distributionFilters);
		setLocalTimeDayFilter(useFilterStore.getState().timeDayFilter);
		setShowPopup(false);
	}, [setShowPopup]);

	const handleReset = useCallback(() => {
		setLocalLevelFilter([]);
		setLocalGradingFilter([]);
		setLocalDistributionFilters([]);
		setLocalTimeDayFilter(EMPTY_TIME_DAY_FILTER);
	}, []);

	// Only while focus is in the filter panel: it sits beside the page, so Enter in the search box
	// or on the calendar must not save it
	const handleFilterKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
		// Enter on a button (Cancel, Reset, a day, All/None) does that button's job, not Save
		if (event.key === 'Enter' && event.target instanceof HTMLButtonElement) {
			return;
		}
		if (event.key === 'Enter') {
			event.preventDefault();
			event.stopPropagation();
			handleSave();
		} else if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			handleCancel();
		}
	};
	const settingsButtonRef = useRef<HTMLButtonElement>(null);
	const filterPanelAnchor = useCallback(
		() => settingsButtonRef.current?.closest('.calendar-sidebar'),
		[]
	);

	const handleSettingsChange = (event) => {
		event.stopPropagation();
		// The panel leaves this button usable: a second click closes it, as Cancel
		if (showPopup) {
			handleCancel();
			return;
		}
		// Start from the store: chips change filters outside the modal, and the persisted ones
		// arrive after this component mounted (so the modal never shows them unset, and Save
		// never wipes them). "Fits my week" is only the toggle under the search bar.
		const stored = useFilterStore.getState();
		setLocalLevelFilter(stored.levelFilter);
		setLocalGradingFilter(stored.gradingFilter);
		setLocalDistributionFilters(stored.distributionFilters);
		setLocalTimeDayFilter(stored.timeDayFilter);
		setShowPopup(true);
	};

	const handleLocalLevelFilterChange = (level) => {
		if (localLevelFilter.includes(level)) {
			setLocalLevelFilter(localLevelFilter.filter((item) => item !== level));
		} else {
			setLocalLevelFilter([...localLevelFilter, level]);
		}
	};

	const handleLocalGradingFilterChange = (grading) => {
		if (localGradingFilter.includes(grading)) {
			setLocalGradingFilter(localGradingFilter.filter((item) => item !== grading));
		} else {
			setLocalGradingFilter([...localGradingFilter, grading]);
		}
	};

	// Claims the single in-flight slot shared by create/delete/duplicate/rename. Returns
	// false if one of them is already running, in which case the caller must bail out.
	const beginScheduleAction = (): boolean => {
		if (scheduleActionPendingRef.current) {
			return false;
		}
		scheduleActionPendingRef.current = true;
		setScheduleActionPending(true);
		return true;
	};

	const endScheduleAction = () => {
		scheduleActionPendingRef.current = false;
		setScheduleActionPending(false);
	};

	const handleCreateSchedule = async () => {
		const { name, ok } = checkCalendarName(newScheduleName);
		if (!ok || !termFilter) {
			return;
		}
		if (!beginScheduleAction()) {
			return;
		}

		try {
			const created = await createCalendar(name, Number(termFilter));
			if (!created) {
				reportActionFailure(
					`create "${name}"`,
					`Could not create "${name}". Please try again.`,
					`Could not create "${name}". A calendar with that name may already exist.`
				);
				return;
			}

			reportActionSuccess();
			const newSchedule = { id: String(created.id), name: created.name };
			setSchedules((prev) => [...prev, newSchedule]);
			setNewScheduleName('');
			setShowCreateModal(false);
			await selectCalendar(newSchedule, termFilter);
		} finally {
			endScheduleAction();
		}
	};

	const handleDeleteSchedule = async (schedule: Schedule) => {
		if (!termFilter || schedules.length <= 1) {
			return;
		}
		if (!beginScheduleAction()) {
			return;
		}

		try {
			await whenWritesDone(schedule.id);
			const deleted = await deleteCalendar(schedule.name, Number(termFilter));
			if (!deleted) {
				reportActionFailure(
					`delete "${schedule.name}"`,
					`Could not delete "${schedule.name}". Please try again.`
				);
				return;
			}

			reportActionSuccess();
			announce(`Deleted calendar ${schedule.name}`);
			const deletedIndex = schedules.findIndex((s) => s.id === schedule.id);
			const remaining = schedules.filter((s) => s.id !== schedule.id);
			setSchedules(remaining);
			setShowEditModal(false);

			// If we deleted the active calendar, switch to its neighbour: the tab now in its place,
			// or the one before when it was the last (and load its events)
			if (activeScheduleId === schedule.id && remaining.length > 0) {
				const neighbour = remaining[Math.min(Math.max(deletedIndex, 0), remaining.length - 1)];
				await selectCalendar(neighbour, termFilter);
			}
			// The deleted tab's pencil opened the dialog and is gone: focus the selected tab
			focusSelectedTab();
		} finally {
			endScheduleAction();
		}
	};

	const handleDuplicateSchedule = async (schedule: Schedule) => {
		if (!termFilter) {
			return;
		}

		if (!beginScheduleAction()) {
			return;
		}

		try {
			const newCalendarName = getUniqueCopyName(
				schedule.name,
				schedules.map((s) => s.name)
			);

			// The copy includes the saves still on their way
			await whenWritesDone(schedule.id);
			const duplicate = await duplicateCalendar(schedule.name, newCalendarName, Number(termFilter));
			if (!duplicate) {
				reportActionFailure(
					`duplicate "${schedule.name}"`,
					`Could not duplicate "${schedule.name}". Please try again.`
				);
				return;
			}

			reportActionSuccess();
			announce(`Duplicated calendar ${schedule.name} as ${duplicate.name}`);
			const newSchedule = { id: String(duplicate.id), name: duplicate.name };
			setSchedules((prev) => [...prev, newSchedule]);
			setShowEditModal(false);
			await selectCalendar(newSchedule, termFilter);
			focusSelectedTab();
		} finally {
			endScheduleAction();
		}
	};

	const handleUpdateSchedule = async (schedule: Schedule) => {
		const { name: newName, ok } = checkCalendarName(newScheduleName);
		if (!ok || !termFilter) {
			return;
		}

		// Nothing to do if the name didn't change
		if (newName === schedule.name) {
			setNewScheduleName('');
			setShowEditModal(false);
			return;
		}

		if (!beginScheduleAction()) {
			return;
		}

		try {
			// A queued save to the old name would 404 after the rename
			await whenWritesDone(schedule.id);
			const updated = await renameCalendar(schedule.name, newName, Number(termFilter));
			if (!updated) {
				reportActionFailure(
					`rename to "${newName}"`,
					`Could not rename to "${newName}". Please try again.`,
					`Could not rename to "${newName}". A calendar with that name may already exist.`
				);
				return;
			}

			reportActionSuccess();
			setSchedules((prev) => prev.map((s) => (s.id === schedule.id ? { ...s, name: newName } : s)));

			// Only touch the store if the renamed calendar is the active one
			if (schedule.id === activeScheduleId) {
				setActiveCalendarName(newName);
			}
			setNewScheduleName('');
			setShowEditModal(false);
		} finally {
			endScheduleAction();
		}
	};

	const distributionAreasInverse = invert(distributionAreas);

	const modalContent =
		isClient && showPopup ? (
			<FilterPanel getAnchor={filterPanelAnchor} onKeyDown={handleFilterKeyDown}>
				<div className='grid grid-cols-1 gap-6 lg:grid-cols-2'>
					{/* Time first, as in the PLAN-10 Figma */}
					<div className='lg:col-span-2'>
						<TimeDayFilter value={localTimeDayFilter} onChange={setLocalTimeDayFilter} />
					</div>
					<div>
						<FormLabel>Distribution area</FormLabel>
						<Autocomplete
							multiple={true}
							autoHighlight
							options={Object.keys(distributionAreas).filter(Boolean)}
							placeholder='Distribution area'
							variant='soft'
							// Placeholder at full opacity: Joy's default (0.64) is about 3.8:1, below 4.5:1
							sx={{ '& input::placeholder': { color: '#555e68', opacity: 1 } }}
							value={localDistributionFilters
								.map((distribution) => distributionAreasInverse[distribution])
								.filter(Boolean)}
							isOptionEqualToValue={(option, value) => value === '' || option === value}
							onChange={(event, newDistributions: string[] | null) => {
								event.stopPropagation();
								if (!newDistributions) {
									setLocalDistributionFilters([]);
									return;
								}

								const uniqueDistributions = newDistributions
									.filter((distribution) => distributionAreas[distribution] !== undefined)
									.map((distribution) => distributionAreas[distribution])
									.filter(Boolean);

								setLocalDistributionFilters(uniqueDistributions);
							}}
							getOptionLabel={(option) => option.toString()}
							renderOption={(props, option) => (
								<AutocompleteOption {...props} key={option}>
									<ListItemContent>{option}</ListItemContent>
								</AutocompleteOption>
							)}
						/>
					</div>
					<div role='group' aria-labelledby='level-filter-label'>
						<FormLabel id='level-filter-label' component='div'>
							Course level
						</FormLabel>
						<div className='grid grid-cols-3'>
							{Object.keys(levels).map((level) => (
								<div key={level} className='mb-2 flex items-center'>
									<Checkbox
										size='sm'
										id={`level-${level}`}
										name='level'
										checked={localLevelFilter.includes(levels[level] ?? '')}
										onChange={() => {
											if (levels[level]) {
												handleLocalLevelFilterChange(levels[level]);
											}
										}}
									/>
									<label
										htmlFor={`level-${level}`}
										className='ml-2 text-sm font-medium text-gray-800'
									>
										{level}
									</label>
								</div>
							))}
						</div>
					</div>
					<div role='group' aria-labelledby='grading-filter-label'>
						<FormLabel id='grading-filter-label' component='div'>
							Allowed grading
						</FormLabel>
						<div className='grid grid-cols-3'>
							{grading.map((grading) => (
								<div key={grading} className='mb-2 flex items-center'>
									<Checkbox
										size='sm'
										id={`grading-${grading}`}
										name='grading'
										checked={localGradingFilter.includes(grading)}
										onChange={() => handleLocalGradingFilterChange(grading)}
									/>
									<label
										htmlFor={`grading-${grading}`}
										className='ml-2 text-sm font-medium text-gray-800'
									>
										{grading}
									</label>
								</div>
							))}
						</div>
					</div>
				</div>
				<footer className='sticky bottom-0 -mx-6 mt-5 border-t border-gray-200 bg-white px-6 py-3 text-right'>
					<div className='text-right'>
						<Button
							variant='soft'
							color='primary'
							onClick={handleSave}
							size='md'
							// An empty or backwards time window can't be saved (it would filter nothing)
							disabled={Boolean(timeRangeError(localTimeDayFilter))}
						>
							Save
						</Button>
						<Button variant='soft' color='danger' onClick={handleReset} sx={{ ml: 2 }} size='md'>
							Reset
						</Button>
						<Button variant='soft' color='neutral' onClick={handleCancel} sx={{ ml: 2 }} size='md'>
							Cancel
						</Button>
					</div>
				</footer>
			</FilterPanel>
		) : null;

	return (
		<>
			{/* Calendar tabs render in page.tsx's top-row slot; their state and dialogs stay here */}
			{tabsTarget &&
				createPortal(
					<CalendarTabs
						calendars={schedules}
						activeId={activeScheduleId}
						onSelect={(schedule) => {
							void selectCalendar(schedule, termFilter);
						}}
						onEdit={(schedule) => {
							// A confirm left open by another way of closing must not greet this calendar
							setConfirmingDelete(false);
							setDialogFailure(null);
							setEditingSchedule(schedule);
							setNewScheduleName(schedule.name);
							setShowEditModal(true);
						}}
						onCreate={() => {
							setDialogFailure(null);
							setNewScheduleName('');
							setShowCreateModal(true);
						}}
					/>,
					tabsTarget
				)}

			<section className='calendar-search calendar-search--controls' aria-label='Search courses'>
				<div className='search-header'>
					<div className='search-input-container'>
						<div className='search-icon'>
							<MagnifyingGlassIcon className='icon' strokeWidth={1.5} aria-hidden='true' />
						</div>

						<input
							type='text'
							name='search'
							id='search'
							className='search-input'
							placeholder='Search courses'
							// The same cap the recent searches and the server use
							maxLength={120}
							aria-label='Search courses'
							autoComplete='off'
							value={inputValue}
							onChange={handleInputChange}
							{...recentMenu.inputProps}
							onKeyDown={handleInputKeyDown}
						/>
						{/* Right after the input, so Tab reaches Clear before the settings button */}
						<RecentSearchesMenu
							visible={recentMenu.visible}
							searches={recentMenu.shown}
							activeIndex={recentMenu.activeIndex}
							onSelect={recentMenu.select}
							onClear={() => {
								clearRecentSearches();
								recentMenu.close();
								recentMenu.focusInput();
							}}
							containerRef={recentMenu.containerRef}
							onBlur={recentMenu.onMenuBlur}
						/>
						<button
							ref={settingsButtonRef}
							type='button'
							className='search-settings-button'
							onClick={handleSettingsChange}
							aria-expanded={showPopup}
							aria-label={
								settingsFilterCount > 0
									? `Adjust search settings, ${settingsFilterCount} filter${settingsFilterCount === 1 ? '' : 's'} on`
									: 'Adjust search settings'
							}
						>
							<AdjustmentsHorizontalIcon
								className={`h-4 w-4 ${areFiltersActive() ? 'text-blue-500' : 'text-gray-500 group-hover:text-gray-600'}`}
								strokeWidth={1.5}
								aria-hidden='true'
							/>
							{settingsFilterCount > 0 && (
								<span className='search-settings-count' aria-hidden='true'>
									{settingsFilterCount}
								</span>
							)}
						</button>
					</div>

					<CalendarScheduleFilterBar
						meta={shownMeta}
						searchFailed={searchFailed}
						onRetry={() => {
							setActionError(null);
							retrySearch();
						}}
					/>
				</div>
			</section>

			<SelectedCourses
				headerAction={
					// Small version of the original slate ButtonWidget
					<SlateButton
						type='button'
						variant='outline'
						size='sm'
						onClick={() => void exportCalendar()}
						aria-label='Export calendar (.ics)'
						title='Export calendar (.ics)'
						className='h-7 gap-1 rounded-lg border border-solid border-slate-300 bg-slate-200 pl-1.5 pr-2 font-normal text-slate-800 shadow-none hover:bg-slate-100'
					>
						<ArrowUpTrayIcon className='h-4 w-4' aria-hidden='true' />
						Export
					</SlateButton>
				}
			/>

			<section
				className={`calendar-search calendar-search--results ${shownResults.length > VIRTUALIZE_AFTER ? 'calendar-search--fill' : ''}`}
				aria-label='Search results'
			>
				<div className='search-results'>
					<CalendarSearchResults courses={shownResults} />
				</div>
			</section>
			<Snackbar
				open={exportNotice !== null}
				autoHideDuration={9000}
				// Not on a click elsewhere: pressing Export again would close the notice it just
				// showed (the click is outside the snackbar). Its X and the timeout close it.
				onClose={(_, reason) => {
					if (reason !== 'clickaway') {
						setExportNotice(null);
					}
				}}
				sx={{
					padding: 0, // Ensure no extra padding
					boxShadow: 'none', // Remove potential shadow effects
				}}
			>
				{/* Guidance is neutral; red is kept for real failures */}
				<Alert
					onClose={() => setExportNotice(null)}
					severity={exportNotice?.severity ?? 'info'}
					variant='filled'
					// Filled info is #0288d1 (white 3.9:1); a deeper shade of the same blue is 4.8:1
					sx={exportNotice?.severity === 'info' ? { backgroundColor: '#0277bd' } : undefined}
				>
					{exportNotice?.message}
				</Alert>
			</Snackbar>

			<Snackbar
				open={actionError !== null}
				autoHideDuration={5000}
				onClose={() => setActionError(null)}
				sx={{
					padding: 0,
					boxShadow: 'none',
				}}
			>
				<Alert onClose={() => setActionError(null)} severity='error' variant='filled'>
					{actionError}
					{actionError === SEARCH_FAILED && (
						<button
							type='button'
							className='ml-2 rounded px-1 font-semibold text-white underline hover:bg-white/10'
							onClick={() => {
								setActionError(null);
								retrySearch();
							}}
						>
							Try again
						</button>
					)}
				</Alert>
			</Snackbar>
			{/* "Removed COS 226 · Undo" for 10 seconds after a remove or a section change */}
			<Snackbar
				// Each change gets its own snackbar and timer (two removes have different times)
				key={undo?.at ?? undo?.message}
				open={undo !== null}
				// 10 seconds, and never while keyboard focus is on Undo (the timer also pauses on hover)
				autoHideDuration={10000}
				onClose={(_, reason) => {
					if (reason === 'clickaway') {
						return;
					}
					const hadFocus = Boolean(document.activeElement?.closest('.MuiSnackbar-root'));
					if (reason === 'timeout' && hadFocus) {
						return;
					}
					clearUndo();
					// Focus was on Undo: to the search box, never to a Remove button (a following
					// Enter would remove another course)
					if (hadFocus) {
						requestAnimationFrame(focusSearchBox);
					}
				}}
				sx={{ padding: 0, boxShadow: 'none' }}
			>
				<Alert
					severity='info'
					variant='filled'
					icon={false}
					// Not an assertive alert: the message is announced politely above
					role='none'
					sx={{ backgroundColor: '#1e293b', alignItems: 'center' }}
					action={
						<button
							type='button'
							className='rounded px-2 py-0.5 text-sm font-semibold text-sky-200 underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-white'
							// After a keyboard remove, focus moves here so Undo can be reached at all
							autoFocus={undo?.fromKeyboard}
							onClick={(event) => {
								// A held Enter repeats onto this button: ignore that, not a real press
								if (
									event.detail === 0 &&
									undo?.fromKeyboard &&
									Date.now() - (undo.at ?? 0) < HELD_KEY_GUARD_MS
								) {
									return;
								}
								// Said only when something came back (not after an expired login)
								if (undo?.run()) {
									announce(
										undo.message
											.replace(/^Removed /, 'Restored ')
											.replace(/^Changed /, 'Changed back ')
									);
								}
								// The snackbar closes under the focus: to the search box, not a Remove
								// button (a repeated Enter would remove the course again)
								requestAnimationFrame(focusSearchBox);
							}}
						>
							Undo
						</button>
					}
				>
					{undo?.message}
				</Alert>
			</Snackbar>
			{modalContent}
			{showCreateModal && (
				<Modal label='Create new calendar' onClose={() => setShowCreateModal(false)}>
					<div className='flex flex-col gap-4'>
						<div className='text-center'>
							<h2 className='text-center text-3xl font-bold'>
								Create <span style={{ color: '#7f23cf' }}>New Calendar</span>
							</h2>
							<hr className='mt-2 border-b-2 border-black' />
						</div>
						<label htmlFor='calendar-name-input' className='text-lg font-bold'>
							Calendar name:
						</label>

						<input
							type='text'
							value={newScheduleName}
							onChange={(e) => {
								setNewScheduleName(typedCalendarName(e));
							}}
							onCompositionEnd={(e) => {
								setNewScheduleName(nameAfterComposition(e));
							}}
							onKeyDown={(e) => {
								// Enter creates, as the Create button would (not the Enter that ends an
								// input method's composition)
								if (
									e.key === 'Enter' &&
									!e.nativeEvent.isComposing &&
									// Safari sends the composing Enter after compositionend: keyCode 229
									e.nativeEvent.keyCode !== 229 &&
									!scheduleActionPending &&
									nameOk
								) {
									e.preventDefault();
									void handleCreateSchedule();
								}
							}}
							id='calendar-name-input'
							placeholder='New Calendar'
							aria-describedby='calendar-name-hint'
							// Invalid only once something was typed (an empty new field is not an error yet)
							aria-invalid={newScheduleName !== '' && !nameOk}
							className='rounded-full border border-black px-3 py-2 placeholder:text-gray-500'
						/>
						<CalendarNameHint name={newScheduleName} error={nameError} />
						<DialogFailureNote failure={dialogFailure} />

						<div className='flex flex-wrap justify-center gap-x-10 gap-y-3'>
							<button
								style={{
									backgroundColor: '#4b5563', // gray-600: white text 7.6:1 (was #9ca3af, 2.5:1)
									color: 'white',
									fontWeight: 'bold',
									padding: '8px 40px',
									borderRadius: '10px',
								}}
								onClick={() => setShowCreateModal(false)}
							>
								Cancel
							</button>
							<button
								style={{
									backgroundColor: '#047857', // emerald-700: 5.5:1 (was #10b981, 2.5:1)
									color: 'white',
									fontWeight: 'bold',
									padding: '8px 40px',
									borderRadius: '10px',
									opacity: scheduleActionPending || !nameOk ? 0.5 : 1,
								}}
								onClick={handleCreateSchedule}
								disabled={scheduleActionPending || !nameOk}
							>
								Create
							</button>
						</div>
					</div>
				</Modal>
			)}

			{showEditModal && editingSchedule && (
				<Modal
					label='Edit calendar'
					onClose={() => {
						setConfirmingDelete(false);
						setShowEditModal(false);
					}}
				>
					<div className='flex flex-col gap-4'>
						<div className='text-center'>
							<h2 className='text-center text-3xl font-bold'>
								Edit <span style={{ color: '#7f23cf' }}> Calendar</span>
							</h2>
							<hr className='mt-2 border-b-2 border-black' />
						</div>
						<label htmlFor='calendar-name-input' className='text-lg font-bold'>
							Calendar name:
						</label>

						<input
							type='text'
							value={newScheduleName}
							onChange={(e) => {
								setNewScheduleName(typedCalendarName(e));
							}}
							onCompositionEnd={(e) => {
								setNewScheduleName(nameAfterComposition(e));
							}}
							// Not editable while the delete confirm asks (Tab stays in the confirm)
							inert={confirmingDelete || undefined}
							onKeyDown={(e) => {
								// Enter saves the new name, as the Save button would (not the Enter that
								// ends an input method's composition)
								if (
									e.key === 'Enter' &&
									!e.nativeEvent.isComposing &&
									// Safari sends the composing Enter after compositionend: keyCode 229
									e.nativeEvent.keyCode !== 229 &&
									!scheduleActionPending &&
									nameOk
								) {
									e.preventDefault();
									void handleUpdateSchedule(editingSchedule);
								}
							}}
							id='calendar-name-input'
							placeholder='New Calendar'
							aria-describedby='calendar-name-hint'
							// Invalid only once something was typed (an empty new field is not an error yet)
							aria-invalid={newScheduleName !== '' && !nameOk}
							className='rounded-full border border-black px-3 py-2 placeholder:text-gray-500'
						/>
						<CalendarNameHint name={newScheduleName} error={nameError} />
						<DialogFailureNote failure={dialogFailure} />

						{confirmingDelete ? (
							<div
								role='alertdialog'
								// Esc closes only this confirm, not the Edit dialog under it
								onKeyDown={(event) => {
									if (event.key === 'Escape') {
										event.preventDefault();
										event.stopPropagation();
										closeDeleteConfirm();
									}
								}}
								aria-labelledby='confirm-delete-title'
								className='flex flex-col items-center gap-3 rounded-lg border border-red-200 bg-red-50 p-4'
							>
								<p id='confirm-delete-title' className='m-0 text-center font-semibold text-red-800'>
									Delete &ldquo;{editingSchedule.name}&rdquo;? This can&apos;t be undone.
								</p>
								<div className='flex flex-wrap justify-center gap-3'>
									<button
										type='button'
										autoFocus
										className='rounded-lg bg-gray-500 px-6 py-2 font-bold text-white'
										onClick={closeDeleteConfirm}
									>
										Keep it
									</button>
									<button
										type='button'
										className='rounded-lg bg-red-700 px-6 py-2 font-bold text-white disabled:opacity-50'
										disabled={scheduleActionPending}
										onClick={async () => {
											await handleDeleteSchedule(editingSchedule);
											closeDeleteConfirm();
										}}
									>
										Delete
									</button>
								</div>
							</div>
						) : null}

						{/* Out of reach while the delete confirm is open, so Tab stays in the confirm */}
						<div
							className='flex flex-wrap justify-center gap-3'
							inert={confirmingDelete || undefined}
						>
							<button
								style={{
									backgroundColor: '#4b5563', // gray-600: white text 7.6:1 (was #9ca3af, 2.5:1)
									color: 'white',
									fontWeight: 'bold',
									padding: '8px 20px',
									flex: '1 1 0',
									minWidth: '116px', // fits "Duplicate"
									borderRadius: '10px',
								}}
								onClick={() => setShowEditModal(false)}
							>
								Cancel
							</button>
							<button
								ref={deleteButtonRef}
								style={{
									backgroundColor: '#b91c1c', // red-700: 6.5:1 (was #fa3e3e, 3.6:1)
									color: 'white',
									fontWeight: 'bold',
									padding: '8px 20px',
									flex: '1 1 0',
									minWidth: '116px',
									borderRadius: '10px',
									opacity: schedules.length <= 1 || scheduleActionPending ? 0.5 : 1,
								}}
								onClick={() => setConfirmingDelete(true)}
								disabled={schedules.length <= 1 || scheduleActionPending}
							>
								Delete
							</button>
							<button
								style={{
									backgroundColor: '#0369a1', // sky-700: 5.9:1 (was #1d9ade, 3.1:1)
									color: 'white',
									fontWeight: 'bold',
									padding: '8px 20px',
									flex: '1 1 0',
									minWidth: '116px',
									borderRadius: '10px',
									opacity: scheduleActionPending ? 0.5 : 1,
								}}
								onClick={() => handleDuplicateSchedule(editingSchedule)}
								disabled={scheduleActionPending}
							>
								Duplicate
							</button>
							<button
								style={{
									backgroundColor: '#047857', // emerald-700: 5.5:1 (was #10b981, 2.5:1)
									color: 'white',
									fontWeight: 'bold',
									padding: '8px 20px',
									flex: '1 1 0',
									minWidth: '116px',
									borderRadius: '10px',
									opacity: scheduleActionPending || !nameOk ? 0.5 : 1,
								}}
								onClick={() => handleUpdateSchedule(editingSchedule)}
								disabled={scheduleActionPending || !nameOk}
							>
								Save
							</button>
						</div>
					</div>
				</Modal>
			)}
		</>
	);
};
