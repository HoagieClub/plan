import { type FC } from 'react';
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import type { CalendarEvent } from '@/types';
import { GRID_START_HOUR, minutesToGridRow } from '@/utils/calendarConflicts';
import { DAY_HEADER_PX } from '@/utils/calendarZoom';
import {
	CARD_LINE_PX,
	createCanvasMeasure,
	estimateTextWidth,
	slotOrientation,
	type CardOrientation,
	type MeasureText,
} from '@/utils/cardFit';

import CalendarCard, { cardFitInput, type CalendarCardHighlight } from './CalendarCard';
// import CalendarTime from "./CalendarTime";

interface CalendarGridProps {
	days: string[];
	startHour: number;
	endHour: number;
	events: CalendarEvent[];
	previewEvents?: CalendarEvent[];
	highlightedCourseGuid?: string | null;
	// Drawn height of one hour (px, to 0.1 down)
	hourPx?: number | null;
	onEventClick: (event: CalendarEvent, options?: { fromKeyboard?: boolean }) => void;
}

// Hour labels: "8 AM", "12 PM" (no ":00", so the narrow column reads less crowded)
const formatHour = (hour: number): string => {
	const formattedHour: number = hour % 12 || 12;
	const period: string = hour < 12 ? 'AM' : 'PM';
	return `${formattedHour} ${period}`;
};

const NO_PREVIEW: CalendarEvent[] = [];

const calendarColors = {
	gridBorder: '#E2E8F0',
	dayLabelBg: '#FFFFFF',
	timeLabelText: '#0A0A0A',
};

// The day header row stays on top while the grid scrolls inside its box ("Comfortable" zoom).
// Above raised cards (z-index 2) so a lifted card slides under it.
const STICKY_HEADER = {
	position: 'sticky',
	top: 0,
	zIndex: 5,
	backgroundColor: calendarColors.dayLabelBg,
} as const;

// A highlighted course's blocks are raised
const getHighlight = (highlightedGuid: string | null, guid: string): CalendarCardHighlight =>
	highlightedGuid !== null && highlightedGuid === guid ? 'raised' : null;

// The slot label normally sits above the slot. In the first hour it would cover the day
// header, so it goes below the slot instead; on the first and last day it lines up with the
// column's outer edge instead of centering, so the grid edge never cuts it off.
const FIRST_HOUR_END_ROW = minutesToGridRow((GRID_START_HOUR + 1) * 60);
const slotLabelBelow = (event: CalendarEvent) => event.startRowIndex < FIRST_HOUR_END_ROW;
function slotLabelClass(event: CalendarEvent, dayCount: number, below: boolean): string {
	return [
		'calendar-slot-label',
		below ? 'calendar-slot-label--below' : '',
		event.startColumnIndex === 1 ? 'calendar-slot-label--start' : '',
		event.startColumnIndex === dayCount ? 'calendar-slot-label--end' : '',
	]
		.filter(Boolean)
		.join(' ');
}

// How long the detail label stays after the pointer leaves a block (time to reach the label)
const LABEL_HIDE_DELAY_MS = 150;

const CalendarGrid: FC<CalendarGridProps> = memo(
	({
		days,
		startHour,
		endHour,
		events,
		previewEvents = NO_PREVIEW,
		highlightedCourseGuid = null,
		hourPx = null,
		onEventClick,
	}) => {
		const [hoveredKey, setHoveredKey] = useState<string | null>(null);
		// The label can be hovered (WCAG 1.4.13): leaving a block waits a moment before hiding
		// it, so the pointer can move onto the label; leaving the label hides it
		const hideTimer = useRef<number | undefined>(undefined);
		const onHoverChange = useCallback((key: string | null) => {
			window.clearTimeout(hideTimer.current);
			if (key) {
				setHoveredKey(key);
			} else {
				hideTimer.current = window.setTimeout(() => setHoveredKey(null), LABEL_HIDE_DELAY_MS);
			}
		}, []);
		useEffect(() => () => window.clearTimeout(hideTimer.current), []);
		// Escape dismisses the detail label (WCAG 1.4.13)
		useEffect(() => {
			if (!hoveredKey) {
				return;
			}
			const onKey = (e: KeyboardEvent) => {
				if (e.key === 'Escape') {
					setHoveredKey(null);
				}
			};
			document.addEventListener('keydown', onKey);
			return () => document.removeEventListener('keydown', onKey);
		}, [hoveredKey]);
		// Day column width (px), for the cards' fit-based text: one observer on the first day
		// header, re-measured on window resize and zoom changes
		const firstDayRef = useRef<HTMLDivElement>(null);
		const [columnPx, setColumnPx] = useState<number | null>(null);
		useEffect(() => {
			const element = firstDayRef.current;
			if (!element || typeof ResizeObserver === 'undefined') {
				return;
			}
			const update = () => setColumnPx(Math.round(element.getBoundingClientRect().width));
			update();
			const observer = new ResizeObserver(update);
			observer.observe(element);
			return () => observer.disconnect();
		}, []);
		// Canvas text measuring with the page font (cached per string); estimate until mounted.
		// A hidden card line also reads the user's text-spacing overrides (WCAG 1.4.12: line
		// height, letter and word spacing), re-read when a stylesheet is added, so the cards
		// pick text that fits with them instead of cutting it.
		const [measure, setMeasure] = useState<MeasureText>(() => estimateTextWidth);
		const [linePx, setLinePx] = useState(CARD_LINE_PX);
		const measureKey = useRef<string | null>(null);
		useEffect(() => {
			const probe = document.createElement('span');
			probe.className = 'calendar-card__line calendar-card__line--bold';
			probe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none';
			probe.textContent = 'COS 126';
			const read = () => {
				document.body.appendChild(probe);
				const style = getComputedStyle(probe);
				const px = (value: string) => (Number.isFinite(parseFloat(value)) ? parseFloat(value) : 0);
				const font = getComputedStyle(document.body).fontFamily;
				const letter = px(style.letterSpacing);
				const word = px(style.wordSpacing);
				// A new measure re-renders every card: only when the font or spacing changed, not on
				// each unrelated style write to the page root
				const key = `${font}|${letter}|${word}`;
				if (key !== measureKey.current) {
					measureKey.current = key;
					setMeasure(() => createCanvasMeasure(font, { letter, word }));
				}
				setLinePx(Math.max(CARD_LINE_PX, px(style.lineHeight) || CARD_LINE_PX));
				probe.remove();
			};
			read();
			const observer = new MutationObserver(read);
			observer.observe(document.head, { childList: true });
			observer.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
			return () => observer.disconnect();
		}, []);
		// One text orientation per overlapping slot: all upright, or all turned (slotOrientation)
		const orientations = useMemo(() => {
			const bySlot = new Map<string, CalendarEvent[]>();
			for (const event of [...events, ...previewEvents]) {
				const slot = event.slotKey ?? event.key;
				bySlot.set(slot, [...(bySlot.get(slot) ?? []), event]);
			}
			const result = new Map<string, CardOrientation>();
			for (const [slot, slotEvents] of bySlot) {
				const inputs = slotEvents.map((event) =>
					cardFitInput(event, { width: event.width, hourPx, columnPx, linePx })
				);
				result.set(slot, slotOrientation(inputs, measure));
			}
			return result;
		}, [events, previewEvents, hourPx, columnPx, linePx, measure]);
		const orientationOf = (event: CalendarEvent) => orientations.get(event.slotKey ?? event.key);
		const hoveredEvent = hoveredKey ? events.find((event) => event.key === hoveredKey) : undefined;
		// Zoomed and scrolled: a label drawn above a block near the top of the view would sit under
		// the sticky day header, so it moves below the block (checked before it is painted)
		const labelRef = useRef<HTMLDivElement>(null);
		const [flippedKey, setFlippedKey] = useState<string | null>(null);
		useLayoutEffect(() => {
			const label = labelRef.current;
			const header = firstDayRef.current;
			if (!hoveredKey || flippedKey === hoveredKey || !label || !header) {
				return;
			}
			if (label.getBoundingClientRect().top < header.getBoundingClientRect().bottom) {
				setFlippedKey(hoveredKey);
			}
		}, [hoveredKey, flippedKey]);
		const labelBelow =
			hoveredEvent !== undefined &&
			(slotLabelBelow(hoveredEvent) || flippedKey === hoveredEvent.key);
		const totalRows = (endHour - startHour + 1) * 6; // 10-minute increments
		// Day columns are minmax(0, 1fr) so long labels never push the grid wider than its column;
		// the hour column is as wide as its labels and grows a little on wide screens
		const gridTemplateColumns: string = `minmax(max-content, 7%) repeat(${days.length}, minmax(0, 1fr))`;
		// minmax(0, 1fr): every 10-minute row is the same height whatever the blocks contain
		// The day header is a fixed DAY_HEADER_PX (the zoom math uses the same number)
		const gridTemplateRows: string = `${DAY_HEADER_PX}px repeat(${totalRows}, minmax(0, 1fr))`;

		const headerRows = 2; // Rows taken up by the header

		// The grid's background (corner, day names, hour labels, row lines, day lines) depends only
		// on the days and hours: built once, not again on every hover (the label or highlight)
		const dayKey = days.join('|');
		const background = useMemo(() => {
			const days = dayKey.split('|');
			return (
				<>
					{/* Filled-in top left cell */}
					<div
						style={{
							gridColumn: 1,
							gridRow: 1,
							borderBottom: `1px solid ${calendarColors.gridBorder}`,
							borderRight: `1px solid ${calendarColors.gridBorder}`,
							borderTop: `1px solid ${calendarColors.gridBorder}`,
							borderLeft: `1px solid ${calendarColors.gridBorder}`,
							borderTopLeftRadius: '10px',
							...STICKY_HEADER,
						}}
					/>

					{/* Day labels */}
					{/* TODO: Add the colored circle back to denote the current day. */}
					{days.map((day, index) => (
						<div
							key={`day-label-${index}`}
							ref={index === 0 ? firstDayRef : undefined}
							className='border-b border-r border-t text-center'
							style={{
								display: 'flex',
								alignItems: 'center',
								justifyContent: 'center',
								gridColumn: index + 2,
								gridRow: 1,
								backgroundColor: calendarColors.dayLabelBg,
								borderColor: calendarColors.gridBorder,
								borderTop: `1px solid ${calendarColors.gridBorder}`,
								borderTopRightRadius: index === days.length - 1 ? '10px' : '0',
								// Compact: 13px names, so the hours get the room
								fontSize: '13px',
								lineHeight: '16px',
								...STICKY_HEADER,
							}}
						>
							{day}
						</div>
					))}

					{/* Time labels */}
					{Array.from({ length: endHour - startHour + 1 }, (_, rowIndex) => (
						<div
							key={`time-${rowIndex}`}
							className='calendar-time flex items-center justify-end border-l border-r bg-white pr-2'
							style={{
								fontSize: '0.75rem',
								fontWeight: 'normal',
								fontVariantNumeric: 'tabular-nums',
								gridRow: `${rowIndex * 6 + headerRows} / span 6`,
								gridColumn: '1',
								borderColor: calendarColors.gridBorder,
								borderBottom: `1px solid ${calendarColors.gridBorder}`,
								color: calendarColors.timeLabelText,
								borderBottomLeftRadius: rowIndex === endHour - startHour ? '10px' : '0',
								height: '100%',
								display: 'flex',
								alignItems: 'center',
								justifyContent: 'flex-start',
								// Hours under ~25px (Full day on a short window): the label's padding would
								// hang below the last hour and make the grid scroll by 2px
								overflow: 'hidden',
							}}
						>
							{formatHour(rowIndex + startHour - 1)}
						</div>
					))}

					{/* Grid rows */}
					{Array.from({ length: totalRows }, (_, rowIndex) => (
						<div
							key={`grid-row-${rowIndex}`}
							className='border-b'
							style={{
								gridRow: `${rowIndex + headerRows}`,
								gridColumn: '2 / -1',
								borderColor: calendarColors.gridBorder,
								visibility: (rowIndex + 1) % 6 !== 0 ? 'hidden' : 'visible',
								borderBottomRightRadius: rowIndex === totalRows - 1 ? '10px' : '0',
							}}
						/>
					))}

					{/* Vertical separators for days */}
					{[...Array(days.length + 1)].map((_, colIndex) => (
						<div
							key={`grid-col-${colIndex}`}
							className='border-r'
							style={{
								gridRow: '2 / -1',
								gridColumn: colIndex + 1,
								borderColor: calendarColors.gridBorder,
							}}
						/>
					))}
				</>
			);
		}, [dayKey, startHour, endHour, totalRows]);

		return (
			<div className='calendar-container grid' style={{ gridTemplateColumns, gridTemplateRows }}>
				{background}
				{/* Events */}
				{events.map((event) => (
					<CalendarCard
						key={event.key}
						event={event}
						onEventClick={onEventClick}
						onHoverChange={onHoverChange}
						hourPx={hourPx}
						columnPx={columnPx}
						measure={measure}
						linePx={linePx}
						highlight={getHighlight(highlightedCourseGuid, event.course.guid)}
						width={event.width}
						offsetLeft={event.offsetLeft}
						orientation={orientationOf(event)}
						startIndex={event.startRowIndex}
						endIndex={event.endRowIndex}
					/>
				))}
				{/* Ghost preview of a hovered or focused search result */}
				{previewEvents.map((preview) => (
					<CalendarCard
						key={preview.key}
						event={preview}
						variant='preview'
						hourPx={hourPx}
						columnPx={columnPx}
						measure={measure}
						linePx={linePx}
						width={preview.width}
						offsetLeft={preview.offsetLeft}
						orientation={orientationOf(preview)}
						startIndex={preview.startRowIndex}
						endIndex={preview.endRowIndex}
					/>
				))}
				{/* Crowded slot: which section is selected, shown above the slot on hover/focus */}
				{hoveredEvent?.detailLabel && (
					<div
						ref={labelRef}
						className={slotLabelClass(hoveredEvent, days.length, labelBelow)}
						aria-hidden='true'
						onMouseEnter={() => window.clearTimeout(hideTimer.current)}
						onMouseLeave={() => setHoveredKey(null)}
						style={{
							gridRow: labelBelow
								? `${hoveredEvent.endRowIndex} / span 1`
								: `${hoveredEvent.startRowIndex} / span 1`,
							gridColumn: `${hoveredEvent.startColumnIndex + 1} / span 1`,
						}}
					>
						{hoveredEvent.detailLabel.map((line) => (
							<span key={line} className='calendar-slot-label__line'>
								{line}
							</span>
						))}
					</div>
				)}
				{/* <CalendarTime startHour={startHour} endHour={endHour} /> */}
			</div>
		);
	}
);

CalendarGrid.displayName = 'CalendarGrid' as const;
export default CalendarGrid;
