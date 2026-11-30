import { type FC, type MouseEvent, type ReactNode } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { TrashIcon, XMarkIcon } from '@heroicons/react/20/solid';

import { InfoComponentPopOver } from '@/components/InfoComponent/InfoComponentPopOver';
import useCalendarStore, {
	CALENDAR_LOAD_FAILED,
	useCourseSlots,
	useTermConflicts,
	useTermEvents,
} from '@/store/calendarSlice';
import { useFilterStore } from '@/store/filterSlice';
import { withStorage } from '@/utils/browserStorage';
import {
	courseSectionSummary,
	describeConflicts,
	uniqueLabels,
	unresolvedCourseGuids,
} from '@/utils/calendarConflicts';
import { courseCode, courseLevel, getCourseLook, preferredSlot } from '@/utils/courseColors';
import { type LastRemove, isFollowUpClick, isRepeatRemove } from '@/utils/removeGuard';
import {
	LIST_MIN_PX,
	LIST_PADDING,
	MIN_ROWS,
	ROW_HEIGHT,
	allRowsHeight,
	clampListHeight,
	listMaxHeight,
} from '@/utils/selectedCoursesHeight';

import styles from './SelectedCourses.module.css';

const MAX_ROWS = 5;
// By default the box takes at most this share of the sidebar
const MAX_SHARE = 0.4;
// The height the divider chose (px), remembered; null = default
const HEIGHT_STORAGE_KEY = 'hoagieplan.selectedCoursesHeight';
// Dragged down, the list goes as far as its last course (listMaxHeight), and never past the
// calendar's bottom edge: there the results below shrink to nothing (their box keeps only its
// padding and border, 19px). It always shows at least two rows (MIN_ROWS).
const RESULTS_MIN_PX = 19;
// The box's top + bottom border, and the sidebar gap (keep in sync with the CSS gap and the
// divider's -12px margin)
const BOX_BORDER_PX = 2;
const SIDEBAR_GAP_PX = 12;
// Keyboard steps on the divider (Shift: bigger)
const KEY_STEP_PX = 16;
const KEY_STEP_LARGE_PX = 64;

function readStoredHeight(): number | null {
	const value = Number(withStorage((store) => store.getItem(HEIGHT_STORAGE_KEY), null));
	return Number.isFinite(value) && value > 0 ? value : null;
}

// Storage blocked: the split still works for this visit
function storeHeight(height: number | null) {
	withStorage((store) => {
		if (height === null) {
			store.removeItem(HEIGHT_STORAGE_KEY);
		} else {
			store.setItem(HEIGHT_STORAGE_KEY, String(Math.round(height)));
		}
	}, undefined);
}

interface SelectedCoursesProps {
	// Shown at the right of the header (the Export button)
	headerAction?: ReactNode;
}

/**
 * The Details button's name: what the row shows (code, sections, title), and that a section is
 * still to pick, so the name says what the stripes do.
 */
export function selectedCourseDetailsLabel(
	code: string,
	sections: string | undefined,
	title: string,
	unresolved: boolean
): string {
	const shown = sections ? `${code} ${sections}` : code;
	return `Details for ${shown}, ${title}${unresolved ? ', pick a section' : ''}`;
}

// Selected courses as mini grid cards, with a resizable divider below (bars and divider adapted from PR #501, DEV-728, by Hannah Choi)
export const SelectedCourses: FC<SelectedCoursesProps> = ({ headerAction }) => {
	const { termFilter } = useFilterStore((state) => state);
	const selectedCourses = useTermEvents(termFilter);
	const conflicts = useTermConflicts(termFilter);
	const courseSlots = useCourseSlots(termFilter);
	const unresolvedCourses = useMemo(
		() => unresolvedCourseGuids(selectedCourses),
		[selectedCourses]
	);
	const removeCourse = useCalendarStore((state) => state.removeCourse);
	const loadFailed = useCalendarStore((state) => state.error === CALENDAR_LOAD_FAILED);
	const loadCourses = useCalendarStore((state) => state.loadCourses);
	// A second click on the same course's × (a double-click) is ignored for a moment; another
	// row's × works at once. Undo covers a remove that was not meant.
	const lastRemove = useRef<LastRemove | null>(null);
	const onRemoveClick = (event: MouseEvent<HTMLButtonElement>, key: string) => {
		// The second click of a double-click lands on the next row's ×, which moved up under the
		// mouse when the first click removed this row: ignore it
		if (isFollowUpClick(event.detail)) {
			return;
		}
		const now = Date.now();
		if (isRepeatRemove(lastRemove.current, key, now)) {
			return;
		}
		lastRemove.current = { key, at: now };
		// detail 0: Enter or Space, so the Undo that follows takes focus
		removeCourse(key, { fromKeyboard: event.detail === 0 });
	};
	const highlightedCourseGuid = useCalendarStore((state) => state.highlightedCourseGuid);
	const setHighlightedCourse = useCalendarStore((state) => state.setHighlightedCourse);
	const clearHighlightedCourse = useCalendarStore((state) => state.clearHighlightedCourse);

	// One row per course, in add order (its lowest event id, the order colors use), so a reload
	// or a duplicated calendar lists the courses the same way. A course put back by Undo keeps
	// the row it had (rowOrder), not the end its new ids would give it.
	const uniqueCourses = useMemo(() => {
		const firstEvent = new Map<string, (typeof selectedCourses)[number]>();
		const addOrder = new Map<string, number>();
		for (const event of selectedCourses) {
			const guid = event.course.guid;
			if (!firstEvent.has(guid)) {
				firstEvent.set(guid, event);
			}
			const id = event.rowOrder ?? event.eventId ?? Number.POSITIVE_INFINITY;
			addOrder.set(guid, Math.min(addOrder.get(guid) ?? Number.POSITIVE_INFINITY, id));
		}
		// Stable: courses without ids (not saved yet) keep their place among themselves, last
		return [...firstEvent.values()].sort(
			(a, b) =>
				(addOrder.get(a.course.guid) ?? Number.POSITIVE_INFINITY) -
					(addOrder.get(b.course.guid) ?? Number.POSITIVE_INFINITY) || 0
		);
	}, [selectedCourses]);

	// Default: whole rows within 40% of the sidebar (max five); a moved divider sets an exact height
	const sectionRef = useRef<HTMLElement>(null);
	const headerRef = useRef<HTMLDivElement>(null);
	const listRef = useRef<HTMLUListElement>(null);
	const [defaultRows, setDefaultRows] = useState(MAX_ROWS);
	// Room from the list top to the calendar's bottom edge
	const [room, setRoom] = useState(MAX_ROWS * ROW_HEIGHT + LIST_PADDING);
	const [chosenHeight, setChosenHeight] = useState<number | null>(null);
	useEffect(() => {
		setChosenHeight(readStoredHeight());
	}, []);
	useEffect(() => {
		const sidebar = sectionRef.current?.parentElement;
		if (!sidebar || typeof ResizeObserver === 'undefined') {
			return;
		}
		const update = () => {
			const header = headerRef.current?.offsetHeight ?? 0;
			const budget = sidebar.clientHeight * MAX_SHARE - header - LIST_PADDING;
			setDefaultRows(Math.max(MIN_ROWS, Math.min(MAX_ROWS, Math.floor(budget / ROW_HEIGHT))));
			// Room from the list top to the sidebar bottom (level with the calendar's bottom)
			const list = listRef.current;
			const space = list
				? sidebar.getBoundingClientRect().bottom -
					list.getBoundingClientRect().top -
					BOX_BORDER_PX -
					SIDEBAR_GAP_PX -
					RESULTS_MIN_PX
				: MAX_ROWS * ROW_HEIGHT;
			setRoom(Math.floor(space));
		};
		update();
		const observer = new ResizeObserver(update);
		observer.observe(sidebar);
		// The box itself: the list moves up when the "Courses you add appear here" line goes
		// once the courses load, without the sidebar changing size (the max was 35px short)
		if (sectionRef.current) {
			observer.observe(sectionRef.current);
		}
		// The search box above can grow too (filter chips, the recent searches dropdown)
		const searchBox = sidebar.querySelector<HTMLElement>('.calendar-search--controls');
		if (searchBox) {
			observer.observe(searchBox);
		}
		return () => observer.disconnect();
	}, []);

	// The divider stops where the course list ends (and at the calendar's bottom edge); it is
	// recomputed as courses come and go and as the window resizes
	const maxHeight = listMaxHeight(room, uniqueCourses.length);
	const clampHeight = useCallback(
		(height: number) => clampListHeight(height, maxHeight),
		[maxHeight]
	);
	// With no search results below, the default shows every row (up to the room there is)
	// instead of the 40% share, which left a short list over an empty results box
	const noResults = useCalendarStore((state) => state.calendarSearchResults.length === 0);
	const defaultHeight = Math.min(
		maxHeight,
		noResults
			? Math.max(allRowsHeight(uniqueCourses.length), defaultRows * ROW_HEIGHT + LIST_PADDING)
			: defaultRows * ROW_HEIGHT + LIST_PADDING
	);
	// What is shown: the chosen height (a saved one too) clamped to the max there is now, or the
	// default
	const listHeight = chosenHeight === null ? null : clampHeight(chosenHeight);
	const shownHeight = listHeight ?? defaultHeight;
	const valueNow = Math.min(shownHeight, maxHeight);

	const chooseHeight = (height: number | null) => {
		const next = height === null ? null : clampHeight(height);
		setChosenHeight(next);
		storeHeight(next);
	};

	// Dragging: the list's bottom edge follows the pointer, pixel by pixel
	const dragRef = useRef(false);
	// The height the current drag has reached (null until the pointer moves)
	const dragHeightRef = useRef<number | null>(null);
	useEffect(() => {
		const move = (event: PointerEvent) => {
			const list = listRef.current;
			if (!dragRef.current || !list) {
				return;
			}
			const height = clampHeight(event.clientY - list.getBoundingClientRect().top);
			dragHeightRef.current = height;
			setChosenHeight(height);
		};
		const stop = (event: PointerEvent) => {
			if (!dragRef.current) {
				return;
			}
			dragRef.current = false;
			document.body.style.cursor = '';
			document.body.style.userSelect = '';
			// Saved here, not inside a state updater: the second click of a double-click (which
			// resets the size) must not write the old height back after the reset
			if (event.detail < 2 && dragHeightRef.current !== null) {
				storeHeight(dragHeightRef.current);
			}
		};
		window.addEventListener('pointermove', move);
		window.addEventListener('pointerup', stop);
		window.addEventListener('pointercancel', stop);
		return () => {
			window.removeEventListener('pointermove', move);
			window.removeEventListener('pointerup', stop);
			window.removeEventListener('pointercancel', stop);
			// Unmounted mid-drag: give the page its cursor back
			if (dragRef.current) {
				dragRef.current = false;
				document.body.style.cursor = '';
				document.body.style.userSelect = '';
			}
		};
	}, [clampHeight]);

	// Course guid -> the sections it is taking, "L01 · P05" ("P?" while undecided)
	const sectionsByCourse = useMemo(() => {
		const eventsByCourse = new Map<string, typeof selectedCourses>();
		for (const event of selectedCourses) {
			const list = eventsByCourse.get(event.course.guid) ?? [];
			list.push(event);
			eventsByCourse.set(event.course.guid, list);
		}
		return new Map(
			Array.from(eventsByCourse, ([guid, events]) => [
				guid,
				courseSectionSummary(events).join(' · '),
			])
		);
	}, [selectedCourses]);

	// Course guid -> labels of the other courses' sections it overlaps
	const conflictsByCourse = useMemo(() => {
		const byCourse = new Map<string, Set<string>>();
		for (const event of selectedCourses) {
			const clashes = conflicts.get(event.key);
			if (!clashes) {
				continue;
			}
			const labels = byCourse.get(event.course.guid) ?? new Set<string>();
			uniqueLabels(clashes).forEach((label) => labels.add(label));
			byCourse.set(event.course.guid, labels);
		}
		return new Map(Array.from(byCourse, ([guid, labels]) => [guid, Array.from(labels)]));
	}, [selectedCourses, conflicts]);

	return (
		<>
			<section
				ref={sectionRef}
				className={styles.container}
				aria-labelledby='selected-courses-heading'
			>
				<div ref={headerRef} className={styles.header}>
					<div className={styles.title}>
						<h3 id='selected-courses-heading'>Selected Courses</h3>
						<span className={styles.count} aria-hidden='true'>
							{uniqueCourses.length}
						</span>
						<span className='sr-only'>
							{uniqueCourses.length === 1 ? '1 course' : `${uniqueCourses.length} courses`}
						</span>
					</div>
					{headerAction}
				</div>
				{uniqueCourses.length === 0 &&
					(loadFailed ? (
						// Not "courses you add appear here": the calendar did not load (also after Dismiss)
						<p className={styles.empty} style={{ color: '#991b1b' }}>
							This calendar didn&apos;t load.{' '}
							<button
								type='button'
								className='font-semibold underline'
								onClick={() => void loadCourses(termFilter)}
							>
								Try again
							</button>
						</p>
					) : (
						<p className={styles.empty}>Courses you add appear here.</p>
					))}
				{/* Plain DOM (a handful of courses), so the box can be as tall as its rows */}
				<ul
					id='selected-courses-list'
					ref={listRef}
					className={`${styles.content} visible-scrollbar`}
					// Default: as tall as its rows (up to the cap); moved divider: exactly that tall
					style={listHeight === null ? { maxHeight: defaultHeight } : { height: listHeight }}
				>
					{uniqueCourses.map((course) => {
						const guid = course.course.guid;
						const code = `${course.course.department_code} ${course.course.catalog_number}`;
						const clashes = conflictsByCourse.get(guid) ?? [];
						const unresolved = unresolvedCourses.has(guid);
						const highlighted = highlightedCourseGuid === guid;
						const sections = sectionsByCourse.get(guid);
						const slot = courseSlots.get(guid) ?? preferredSlot(courseCode(course.course));
						return (
							// Hovering the row, or focusing its remove button (focus events bubble up to the
							// row), highlights the course's blocks on the grid. The row is not a tab stop.
							<li
								key={guid}
								className={`${styles.item} ${highlighted ? styles.itemHighlighted : ''}`}
								onMouseEnter={() => setHighlightedCourse(guid)}
								onMouseLeave={() => clearHighlightedCourse(guid)}
								onFocus={() => setHighlightedCourse(guid)}
								onBlur={() => clearHighlightedCourse(guid)}
							>
								{/* The grid card in miniature: same gradient, striped while a section type
							    is still to pick (the stripes alone say so; the title stays) */}
								<div
									className={styles.bar}
									// Same color levels as its grid blocks
									style={getCourseLook(slot, {
										// Highlighted: the solid hover color, even when striped
										level: highlighted ? 4 : courseLevel(unresolved, false),
									})}
								>
									{/* The name opens the course details, as on the search cards; only × removes */}
									<div className={styles.detailsArea}>
										<InfoComponentPopOver
											value={course.course.crosslistings || code}
											dept={course.course.department_code}
											coursenum={String(course.course.catalog_number)}
											courseId={String(course.course.course_id)}
											colorSlot={slot}
										>
											<button
												type='button'
												className={`${styles.barText} ${styles.detailsButton}`}
												aria-label={selectedCourseDetailsLabel(
													code,
													sections,
													course.course.title,
													unresolved
												)}
											>
												<span className={styles.barCode}>
													{code}
													{sections && <span className={styles.barSections}>{sections}</span>}
												</span>
												<span className={styles.barTitle} title={course.course.title}>
													{course.course.title}
												</span>
											</button>
										</InfoComponentPopOver>
									</div>
									<button
										type='button'
										className={styles.removeButton}
										onClick={(event) => onRemoveClick(event, course.key)}
										aria-label={`Remove ${code}`}
										title={`Remove ${code}`}
									>
										<XMarkIcon className={`${styles.removeX} h-4 w-4`} aria-hidden='true' />
										<TrashIcon className={`${styles.removeTrash} h-4 w-4`} aria-hidden='true' />
									</button>
								</div>
								{/* Overlaps show only by layout on the grid; screen readers still hear them */}
								{clashes.length > 0 && (
									<span className='sr-only'>{describeConflicts(clashes, clashes.length)}</span>
								)}
							</li>
						);
					})}
				</ul>
			</section>
			{/* Divider (adapted from PR #501, DEV-728, by Hannah Choi) */}
			<div
				className={styles.divider}
				role='separator'
				aria-orientation='horizontal'
				aria-controls='selected-courses-list'
				aria-label='Resize Selected Courses and search results'
				aria-valuemin={LIST_MIN_PX}
				aria-valuemax={maxHeight}
				aria-valuenow={valueNow}
				aria-valuetext={`Selected Courses ${valueNow} pixels tall`}
				tabIndex={0}
				title='Drag to resize; double-click (or Enter) to reset'
				onPointerDown={(event) => {
					event.preventDefault();
					dragRef.current = true;
					dragHeightRef.current = null;
					document.body.style.cursor = 'row-resize';
					document.body.style.userSelect = 'none';
				}}
				onDoubleClick={() => chooseHeight(null)}
				onKeyDown={(event) => {
					if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
						event.preventDefault();
						const step = event.shiftKey ? KEY_STEP_LARGE_PX : KEY_STEP_PX;
						chooseHeight(shownHeight + (event.key === 'ArrowUp' ? -step : step));
					} else if (event.key === 'Home' || event.key === 'End') {
						event.preventDefault();
						chooseHeight(event.key === 'Home' ? LIST_MIN_PX : maxHeight);
					} else if (event.key === 'Enter' || event.key === 'Escape') {
						event.preventDefault();
						chooseHeight(null);
					}
				}}
			/>
		</>
	);
};
