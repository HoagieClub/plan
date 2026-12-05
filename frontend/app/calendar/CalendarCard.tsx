import { memo, type FC, type CSSProperties } from 'react';

import useCalendarStore from '@/store/calendarSlice';
import type { CalendarEvent } from '@/types';
import './Calendar.scss';
import { GRID_MINUTES_PER_ROW, describeConflicts } from '@/utils/calendarConflicts';
import {
	CARD_TAIL_SEPARATOR,
	chooseCardText,
	estimateTextWidth,
	type CardFitInput,
	type CardOrientation,
	type MeasureText,
} from '@/utils/cardFit';
import {
	courseCode,
	courseLevel,
	getCourseLook,
	getHighlightRingColor,
	preferredSlot,
} from '@/utils/courseColors';
import { isFollowUpClick } from '@/utils/removeGuard';

export type CalendarCardVariant = 'event' | 'preview';
// 'raised': this course is highlighted
export type CalendarCardHighlight = 'raised' | null;

interface CalendarCardProps {
	event: CalendarEvent;
	// Called with this card's event (one stable function for every card, so a hover re-renders
	// only the cards whose props change)
	onEventClick?: (event: CalendarEvent, options?: { fromKeyboard?: boolean }) => void;
	width?: number;
	offsetLeft?: number;
	startIndex: number;
	endIndex: number;
	// 'preview' draws the same card, translucent and non-interactive (search hover ghost)
	variant?: CalendarCardVariant;
	highlight?: CalendarCardHighlight;
	// Drawn height of one hour (px, 0.1 down) and width of one day column (px, rounded): the card picks
	// the richest text that fits (utils/cardFit.ts). Unknown before the first measurement.
	hourPx?: number | null;
	columnPx?: number | null;
	// Text measuring with the card font (canvas), shared by all cards
	measure?: MeasureText;
	// The card line height (px), larger when the user overrides text spacing
	linePx?: number;
	// Tells the grid which block is hovered or focused (for the label above a crowded slot)
	onHoverChange?: (key: string | null) => void;
	// The slot's text orientation (CalendarGrid, slotOrientation): one for every block in it
	orientation?: CardOrientation;
}

// Before the grid is measured: the Zoom hour and a typical day column
const FALLBACK_HOUR_PX = 44;
const FALLBACK_COLUMN_PX = 150;

// "10:00 AM" -> "10:00"; the hover label keeps AM/PM
const shortTime = (time: string) => time.split(' ')[0];

/** The room and text a card fits (utils/cardFit.ts); the grid uses it for the slot rule too. */
export function cardFitInput(
	event: CalendarEvent,
	{
		width = 1,
		hourPx = null,
		columnPx = null,
		linePx,
	}: { width?: number; hourPx?: number | null; columnPx?: number | null; linePx?: number }
): CardFitInput {
	return {
		heightPx:
			((event.endRowIndex - event.startRowIndex) *
				(hourPx ?? FALLBACK_HOUR_PX) *
				GRID_MINUTES_PER_ROW) /
			60,
		widthPx: (columnPx ?? FALLBACK_COLUMN_PX) * width - 2,
		dept: event.course.department_code,
		number: String(event.course.catalog_number),
		section: event.section.class_section,
		start: shortTime(event.startTime),
		end: shortTime(event.endTime),
		linePx,
	};
}

/**
 * One meeting of one section on the weekly grid: the original HoagiePlan card (the course's
 * gradient, bold course-ink text, 8px radius, raise on hover). See Calendar.scss for the styles.
 */
const CalendarCard: FC<CalendarCardProps> = ({
	event,
	onEventClick,
	width = 1,
	offsetLeft = 0,
	startIndex,
	endIndex,
	variant = 'event',
	highlight = null,
	hourPx = null,
	columnPx = null,
	measure = estimateTextWidth,
	linePx,
	onHoverChange,
	orientation = 'auto',
}) => {
	const setHighlightedCourse = useCalendarStore((state) => state.setHighlightedCourse);
	const clearHighlightedCourse = useCalendarStore((state) => state.clearHighlightedCourse);

	const dept = event.course.department_code;
	const number = String(event.course.catalog_number);
	const sectionCode = event.section.class_section;
	const isPreview = variant === 'preview';
	// Conflicts are not decorated on the grid (blocks share the slot side by side);
	// the overlap is only read out in the block's accessible name
	const conflictText = describeConflicts(event.conflictLabels ?? [], 3);

	// Card text: the richest variant that fits this block (utils/cardFit.ts). The detail label
	// (hover/focus) and the accessible name always have class, section, day, full time and room.

	const className = [
		'calendar-card',
		// The chosen section in a shared slot: solid next to the lighter (striped) options; it
		// sits above them. No check mark; screen readers hear "Chosen section".
		event.chosenInSharedSlot ? 'calendar-card--chosen' : '',
		// Unpicked: the course ink on soft, low-contrast stripes (same weights as picked)
		event.striped ? 'calendar-card--striped' : '',
		isPreview ? 'calendar-card--preview' : '',
		highlight === 'raised' ? 'calendar-card--raised' : '',
	]
		.filter(Boolean)
		.join(' ');

	const slot = event.colorSlot ?? preferredSlot(courseCode(event.course));
	const style: CSSProperties & { '--ring-color'?: string } = {
		// Rest: L1 (unpicked) or L3 (picked); the highlighted course: L2 or L4
		...getCourseLook(slot, { level: courseLevel(Boolean(event.striped), highlight === 'raised') }),
		gridRow: `${startIndex} / ${endIndex}`,
		gridColumn: `${event.startColumnIndex + 1} / span 1`,
		width: `calc(100% * ${width} - 2px)`,
		marginLeft: `calc(100% * ${offsetLeft} + 1px)`,
		// Highlighted course only: the 1.5px ring color (Calendar.scss .calendar-card--raised)
		...(highlight === 'raised' ? { '--ring-color': getHighlightRingColor(slot) } : {}),
	};

	const summary = `${dept} ${number} ${sectionCode}, ${event.startTime} to ${event.endTime}`;

	// The same input the grid's slot rule sees (CalendarGrid, slotOrientation), so the two
	// never drift apart
	const text = chooseCardText(
		{ ...cardFitInput(event, { width, hourPx, columnPx, linePx }), orientation },
		measure
	);

	const renderLines = (lines: typeof text.lines) =>
		lines.map((line, index) => (
			<span
				key={index}
				className={`calendar-card__line ${line.bold ? 'calendar-card__line--bold' : ''} ${index > 0 && index === text.stackBreak ? 'calendar-card__line--gap' : ''}`}
			>
				{line.text}
				{line.tail ? (
					<span className='calendar-card__tail'>
						{CARD_TAIL_SEPARATOR}
						{line.tail}
					</span>
				) : null}
			</span>
		));
	const content = (
		<span
			className={`calendar-card__body ${text.tight ? 'calendar-card__body--tight' : ''} ${text.narrow ? 'calendar-card__body--narrow' : ''} ${text.vertical ? 'calendar-card__body--vertical' : ''} ${text.letters ? 'calendar-card__body--letters' : ''} ${text.fontPx ? 'calendar-card__body--small' : ''}`}
			// Below 11px only when the text would not fit otherwise (utils/cardFit.ts)
			style={text.fontPx ? ({ '--card-font-px': `${text.fontPx}px` } as CSSProperties) : undefined}
			data-variant={text.variant}
			data-overflows={text.overflows ? 'true' : undefined}
		>
			{renderLines(text.lines)}
		</span>
	);

	if (isPreview) {
		// The search card carries the text for screen readers; the ghost is decoration
		return (
			<div aria-hidden='true' className={className} style={style}>
				{content}
			</div>
		);
	}

	// Only blocks with a section choice react to a click: it picks or un-picks the section
	const isChoosable = event.needsChoice;
	// The detail label already has code, section, time and state; else the summary and hints
	const description = (
		event.detailLabel
			? [event.detailLabel.join('. '), conflictText]
			: [
					summary,
					isChoosable && !event.isChosen ? 'Section option: press to choose it' : null,
					isChoosable && event.isChosen ? 'Chosen section: press to show all options' : null,
					conflictText,
				]
	)
		.filter(Boolean)
		.join('. ');

	const guid = event.course.guid;
	const enter = () => {
		setHighlightedCourse(guid);
		onHoverChange?.(event.key);
	};
	const leave = () => {
		clearHighlightedCourse(guid);
		onHoverChange?.(null);
	};
	return (
		<button
			type='button'
			className={className}
			style={style}
			// Fixed sections are tab stops too (their detail label shows on focus), but a click
			// changes nothing
			// detail 0: Enter or Space, so the Undo that follows takes focus. The second click of a
			// double-click is ignored: the first one already picked (or unpicked) the section.
			onClick={
				isChoosable && onEventClick
					? (click) => {
							if (isFollowUpClick(click.detail, click.timeStamp)) {
								return;
							}
							onEventClick(event, { fromKeyboard: click.detail === 0 });
						}
					: undefined
			}
			aria-pressed={isChoosable ? event.isChosen : undefined}
			aria-label={description}
			// No native tooltip: the grid shows the detail label on hover/focus instead
			onMouseEnter={enter}
			onMouseLeave={leave}
			onFocus={enter}
			onBlur={leave}
		>
			{content}
		</button>
	);
};

// Memoized: hovering a block changes the highlight of one course's blocks, not every block
export default memo(CalendarCard);
