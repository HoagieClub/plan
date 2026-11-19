import type { FC, KeyboardEvent } from 'react';
import { useEffect, useId, useMemo, useRef } from 'react';

import { PlusIcon } from '@heroicons/react/20/solid';

import { InfoComponentPopOver } from '@/components/InfoComponent/InfoComponentPopOver';
import useCalendarStore, { useTermCommittedMeetings } from '@/store/calendarSlice';
import { useSearchCardPrefs } from '@/store/searchCardPrefsSlice';
import type { Course } from '@/types';
import { announce } from '@/utils/announce';
import {
	type CourseFit,
	describeCourseFit,
	evaluateCourseFit,
	fitNote,
} from '@/utils/calendarConflicts';
import { courseCode, getCourseLook, getLevelColors, preferredSlot } from '@/utils/courseColors';
import { courseRating } from '@/utils/courseRating';
import {
	SHOW_DISTRIBUTION_BADGE,
	distributionLabel,
	parseDistributionAreas,
} from '@/utils/distributionAreas';
import { getRatingColor } from '@/utils/ratingColors';

import styles from './CalendarSearchItem.module.css';

// Wait this long on hover before drawing ghosts, so scrolling the list doesn't flicker
const PREVIEW_HOVER_DELAY_MS = 150;

// Shape as well as color tells the fit notes apart (decorative; the text says it)
const FIT_ICONS = { fits: '●', partial: '◐', tba: '○', clash: '✕' } as const;

interface CalendarSearchItemProps {
	course: Course;
	// "Fits my week" is on: the card shows its fit as one visible line (computed by the list)
	fit?: CourseFit;
	showFitNote?: boolean;
}

const CalendarSearchItem: FC<CalendarSearchItemProps> = ({
	course,
	fit: listFit,
	showFitNote = false,
}) => {
	const addCourse = useCalendarStore((state) => state.addCourse);
	const showRating = useSearchCardPrefs((state) => state.showRating);
	const showDistribution = useSearchCardPrefs((state) => state.showDistribution);
	const setPreviewCourse = useCalendarStore((state) => state.setPreviewCourse);
	const clearPreviewCourse = useCalendarStore((state) => state.clearPreviewCourse);
	const hoverTimer = useRef<number | undefined>(undefined);
	const conflictId = useId();

	const termCode = course.guid.slice(0, 4);
	const committed = useTermCommittedMeetings(termCode);
	// The course's own color (preferredSlot), the same as its blocks once added
	const headerSlot = preferredSlot(courseCode(course));

	// Pre-add check against the active calendar's committed classes (results never include
	// courses already on the calendar)
	const fit = useMemo(
		() => listFit ?? evaluateCourseFit(course, committed),
		[listFit, course, committed]
	);

	// "Fits my week" on: one visible line ("Fits", "Clashes with ORF 245 L01"), also read out
	// with the "+" button. Off: no line; clashes are read out only (aria-describedby)
	const note = showFitNote ? fitNote(fit) : null;
	const conflictText = note ? note.text : describeCourseFit(fit);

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
	// One area ("QCR") or options ("CD or EC": one compact split badge, "CD | EC")
	const distributionOptions = parseDistributionAreas(course.distribution_area_short);
	const distribution = distributionOptions.join(' | ');

	return (
		// Hovering the card (after a short delay) or focusing its "+" button shows the ghost
		// preview on the grid; focus events from the button bubble up to the card.
		// Layout adapted from PR #501 (DEV-728) by Hannah Choi.
		<div
			className={`${styles.card} ${note?.kind === 'clash' ? styles.cardClash : ''}`}
			onKeyDown={handleKeyDown}
			onMouseEnter={() => {
				cancelHover();
				hoverTimer.current = window.setTimeout(showPreview, PREVIEW_HOVER_DELAY_MS);
			}}
			onMouseLeave={hidePreview}
			onFocus={showPreview}
			onBlur={hidePreview}
		>
			{/* Header in the course's color: the same gradient as its grid blocks */}
			<div
				className={styles.header}
				style={{
					// L3 like a picked block at rest; the "+" segment darkens to L4 on hover
					...getCourseLook(headerSlot, { level: 3, angle: 90 }),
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
								{/* Rating first, then distribution; turning one off slides the other in */}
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
								{SHOW_DISTRIBUTION_BADGE && distribution && (
									<span
										className={`${styles.badge} ${distributionOptions.length > 1 ? styles.badgeSplit : ''} ${showDistribution ? '' : styles.badgeHidden}`}
										aria-hidden={!showDistribution}
										title={distributionLabel(distributionOptions)}
									>
										<span className='sr-only'>{distributionLabel(distributionOptions)}</span>
										{distributionOptions.map((area, index) => (
											<span key={area} aria-hidden='true' className={styles.badgePart}>
												{index > 0 && <span className={styles.badgeDivider} />}
												{area}
											</span>
										))}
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
					className={styles.addButton}
					onClick={(event) => {
						// From the keyboard, the card leaves the list once added: keep focus in the
						// results (the card now in its place, else the search box), not on the page body
						const fromKeyboard = event.detail === 0;
						const list = event.currentTarget.closest('.calendar-search');
						const addButtons = () =>
							list ? [...list.querySelectorAll<HTMLElement>('button[aria-label^="Add "]')] : [];
						const index = addButtons().indexOf(event.currentTarget);
						void addCourse(course).then(() => {
							const term = course.guid.substring(0, 4);
							const added = Object.values(
								useCalendarStore.getState().selectedCourses[term] ?? {}
							).some((event) => event.course.guid === course.guid);
							if (added) {
								announce(`Added ${code}`);
							}
							if (!fromKeyboard) {
								return;
							}
							requestAnimationFrame(() => {
								if (document.activeElement && document.activeElement !== document.body) {
									return;
								}
								const remaining = addButtons();
								const next =
									remaining[Math.min(Math.max(index, 0), remaining.length - 1)] ??
									document.querySelector<HTMLElement>('input[placeholder="Search courses"]');
								next?.focus();
							});
						});
					}}
					aria-label={`Add ${code}, ${course.title}, to your calendar`}
					aria-describedby={conflictText ? conflictId : undefined}
					title={`Add ${code}`}
				>
					<PlusIcon className='h-4 w-4' aria-hidden='true' />
				</button>
			</div>
			{note && (
				<p className={`${styles.fitNote} ${styles[`fit_${note.kind}`]}`}>
					<span aria-hidden='true' className={styles.fitIcon}>
						{FIT_ICONS[note.kind]}
					</span>
					<span id={conflictId} className={styles.fitText} title={note.text}>
						{note.text}
					</span>
				</p>
			)}
			{!note && conflictText && (
				<span id={conflictId} className='sr-only'>
					{conflictText}
				</span>
			)}
		</div>
	);
};

export default CalendarSearchItem;
