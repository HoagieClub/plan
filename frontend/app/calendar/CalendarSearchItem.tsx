import type { FC, KeyboardEvent } from 'react';
import { useEffect, useId, useMemo, useRef } from 'react';

import { CheckIcon, PlusIcon } from '@heroicons/react/20/solid';

import { InfoComponentPopOver } from '@/components/InfoComponent/InfoComponentPopOver';
import useCalendarStore, { addingKey, useTermCommittedMeetings } from '@/store/calendarSlice';
import { useJustAddedStore } from '@/store/justAddedSlice';
import { useSearchCardPrefs } from '@/store/searchCardPrefsSlice';
import type { Course } from '@/types';
import { announce } from '@/utils/announce';
import { describeCourseFit, evaluateCourseFit } from '@/utils/calendarConflicts';
import { courseCode, getLevelColors, getLiftLook, preferredSlot } from '@/utils/courseColors';
import { courseRating } from '@/utils/courseRating';
import { getRatingColor } from '@/utils/ratingColors';
import { isFollowUpClick } from '@/utils/removeGuard';

import styles from './CalendarSearchItem.module.css';

// Wait this long on hover before drawing ghosts, so scrolling the list doesn't flicker
const PREVIEW_HOVER_DELAY_MS = 150;

interface CalendarSearchItemProps {
	course: Course;
}

const CalendarSearchItem: FC<CalendarSearchItemProps> = ({ course }) => {
	const addCourse = useCalendarStore((state) => state.addCourse);
	// Its add is being saved (only seen when the result came without its sections)
	const adding = useCalendarStore((state) =>
		Boolean(
			state.activeCalendarName &&
				state.addingCourses[addingKey(state.activeCalendarName, course.guid)]
		)
	);
	// Just added with "+": the card stays in place for a moment (ADDED_HOLD_MS), showing "Added"
	const held = useJustAddedStore((state) => Boolean(state.held[course.guid]));
	const holdCard = useJustAddedStore((state) => state.hold);
	const termOfCourse = course.guid.slice(0, 4);
	const added = useCalendarStore(
		(state) =>
			held &&
			Object.values(state.selectedCourses[termOfCourse] ?? {}).some(
				(event) => event.course.guid === course.guid
			)
	);
	const showRating = useSearchCardPrefs((state) => state.showRating);
	const setPreviewCourse = useCalendarStore((state) => state.setPreviewCourse);
	const clearPreviewCourse = useCalendarStore((state) => state.clearPreviewCourse);
	const hoverTimer = useRef<number | undefined>(undefined);
	const conflictId = useId();

	const committed = useTermCommittedMeetings(termOfCourse);
	// The course's own Lift colors, as on its dashboard chip (owner decision B): varied on a full
	// calendar too. The hover ghost on the grid shows the color it would get once added.
	const headerSlot = preferredSlot(courseCode(course));

	// Pre-add check against the active calendar's committed classes (results never include
	// courses already on the calendar)
	const fit = useMemo(() => evaluateCourseFit(course, committed), [course, committed]);

	// Not shown on the card: read out with the "+" button (aria-describedby)
	const conflictText = describeCourseFit(fit);

	const cancelHover = () => {
		window.clearTimeout(hoverTimer.current);
		hoverTimer.current = undefined;
	};

	const showPreview = () => {
		cancelHover();
		setPreviewCourse(course);
	};

	const hidePreview = () => {
		cancelHover();
		clearPreviewCourse(course.guid);
	};

	// Virtuoso unmounts cards that scroll away; don't leave their ghosts behind
	useEffect(
		() => () => {
			window.clearTimeout(hoverTimer.current);
			useCalendarStore.getState().clearPreviewCourse(course.guid);
		},
		[course.guid]
	);

	const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
		if (event.key === 'Escape') {
			hidePreview();
		}
	};

	const code = course.crosslistings || `${course.department_code} ${course.catalog_number}`;
	// Its own rating, or the latest earlier same-title rating ("F25"); no pill when none
	const rated = courseRating(course);
	const rating = rated?.value ?? null;

	return (
		// Hovering the card (after a short delay) or focusing its "+" button shows the ghost
		// preview on the grid; focus events from the button bubble up to the card.
		// Layout adapted from PR #501 (DEV-728) by Hannah Choi.
		<div
			className={styles.card}
			onKeyDown={handleKeyDown}
			onMouseEnter={() => {
				cancelHover();
				hoverTimer.current = window.setTimeout(showPreview, PREVIEW_HOVER_DELAY_MS);
			}}
			onMouseLeave={hidePreview}
			onFocus={showPreview}
			onBlur={hidePreview}
		>
			{/* Header in the course's Lift colors, as on its dashboard chip */}
			<div
				className={styles.header}
				style={{
					// The Lift gradient; the "+" segment lightens on hover and darkens to the slot's
					// L4 while pressed
					...getLiftLook(headerSlot),
					['--course-next' as string]: getLevelColors(headerSlot, 4).c1,
				}}
			>
				{/* The whole code + title area opens the course details; only "+" adds */}
				<div className={styles.detailsArea}>
					<InfoComponentPopOver
						value={code}
						dept={course.department_code}
						coursenum={String(course.catalog_number)}
						courseId={String(course.course_id)}
						colorSlot={headerSlot}
					>
						<button
							type='button'
							className={styles.detailsButton}
							aria-label={`Details for ${code}, ${course.title}`}
						>
							<span className={styles.codeRow}>
								<span className={styles.code} title={code}>
									{code}
								</span>
								{/* Rating badge; turning it off slides it away */}
								{rating !== null && (
									<span
										className={`${styles.badge} ${showRating ? '' : styles.badgeHidden}`}
										aria-hidden={!showRating}
										title={
											rated?.termName
												? `Rating from ${rated.termName}: ${rating.toFixed(2)}`
												: `Rating: ${rating.toFixed(2)}`
										}
									>
										<span
											className={styles.ratingDot}
											style={{ backgroundColor: getRatingColor(rating) }}
										/>
										{rating.toFixed(1)}
										{rated?.termShort && (
											<span className={styles.ratingTerm}>
												<span className='sr-only'>, rating from {rated.termName}</span>
												<span aria-hidden='true'>{rated.termShort}</span>
											</span>
										)}
									</span>
								)}
							</span>
							<span className={styles.headerTitle} title={course.title}>
								{course.title}
							</span>
						</button>
					</InfoComponentPopOver>
				</div>
				<button
					type='button'
					className={`${styles.addButton} ${adding ? styles.addButtonPending : ''}`}
					onClick={(event) => {
						// Already being saved or just added (a double-click, or a press while the "+"
						// waits); the second click of a double-click never adds
						if (adding || added || isFollowUpClick(event.detail, event.timeStamp)) {
							return;
						}
						// From the keyboard, the card leaves the list once added: keep focus in the
						// results (the card now in its place, else the search box), not on the page body
						const fromKeyboard = event.detail === 0;
						const button = event.currentTarget;
						const list = button.closest('.calendar-search');
						const addButtons = () =>
							list ? [...list.querySelectorAll<HTMLElement>('button[aria-label^="Add "]')] : [];
						const index = addButtons().indexOf(button);
						const searchBox = () =>
							document.querySelector<HTMLElement>('input[placeholder="Search courses"]');
						const onCalendar = () => {
							const term = course.guid.substring(0, 4);
							return Object.values(useCalendarStore.getState().selectedCourses[term] ?? {}).some(
								(event) => event.course.guid === course.guid
							);
						};
						const keepFocusInResults = () => {
							if (!fromKeyboard) {
								return;
							}
							requestAnimationFrame(() => {
								if (document.activeElement && document.activeElement !== document.body) {
									return;
								}
								const remaining = addButtons();
								const next =
									remaining[Math.min(Math.max(index, 0), remaining.length - 1)] ?? searchBox();
								next?.focus();
							});
						};
						// When the hold ends, an added card leaves the list: move focus on just before,
						// to the card that takes its place (else the search box), so it never sits on
						// the page body in between
						const handFocusOn = () => {
							if (!fromKeyboard || document.activeElement !== button || !onCalendar()) {
								return;
							}
							const others = addButtons().filter((other) => other !== button);
							const next = others[Math.min(Math.max(index, 0), others.length - 1)] ?? searchBox();
							next?.focus();
						};
						holdCard(course.guid, handFocusOn);
						const saved = addCourse(course);
						// Drawn at once (pending) when the result has its sections: the card shows
						// "Added", and leaves the list once the hold is over
						keepFocusInResults();
						void saved.then(() => {
							if (onCalendar()) {
								announce(`Added ${code}`);
							}
							keepFocusInResults();
						});
					}}
					aria-disabled={adding || added || undefined}
					aria-busy={adding || undefined}
					aria-label={
						added
							? `Added ${code}, ${course.title}, to your calendar`
							: `Add ${code}, ${course.title}, to your calendar`
					}
					aria-describedby={conflictText ? conflictId : undefined}
					title={added ? `Added ${code}` : `Add ${code}`}
				>
					{added ? (
						<CheckIcon className='h-4 w-4' aria-hidden='true' />
					) : (
						<PlusIcon className='h-4 w-4' aria-hidden='true' />
					)}
				</button>
			</div>
			{conflictText && (
				<span id={conflictId} className='sr-only'>
					{conflictText}
				</span>
			)}
		</div>
	);
};

export default CalendarSearchItem;
