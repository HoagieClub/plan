'use client';

// The selected term's calendars as underline tabs (a scrolling tablist); only the selected
// tab has the edit pencil. "+" sits outside the scroller. The pencil is drawn on the selected
// tab but lives outside the tablist (a tablist may only contain tabs), placed over the room the
// selected tab keeps for it.
import { type FC, type KeyboardEvent, useEffect, useRef, useState } from 'react';

import { PencilIcon, PlusIcon } from '@heroicons/react/20/solid';

// The pencil's width, kept free at the right end of the selected tab (Calendar.css)
const PENCIL_PX = 24;

export interface CalendarTab {
	id: string;
	name: string;
}

interface CalendarTabsProps {
	calendars: CalendarTab[];
	activeId: string | null;
	onSelect: (calendar: CalendarTab) => void;
	onEdit: (calendar: CalendarTab) => void;
	onCreate: () => void;
}

export const CalendarTabs: FC<CalendarTabsProps> = ({
	calendars,
	activeId,
	onSelect,
	onEdit,
	onCreate,
}) => {
	const scrollerRef = useRef<HTMLDivElement>(null);
	const navRef = useRef<HTMLElement>(null);
	const selectedCalendar = calendars.find((calendar) => calendar.id === activeId) ?? null;
	// Where the pencil goes: the right end of the selected tab (null while it is scrolled away)
	const [pencil, setPencil] = useState<{ left: number; top: number; height: number } | null>(null);
	useEffect(() => {
		const scroller = scrollerRef.current;
		const nav = navRef.current;
		if (!scroller || !nav) {
			return;
		}
		const place = () => {
			const item = scroller.querySelector<HTMLElement>('.cal-tabs__item--selected');
			if (!item) {
				setPencil(null);
				return;
			}
			const box = item.getBoundingClientRect();
			const strip = scroller.getBoundingClientRect();
			const base = nav.getBoundingClientRect();
			const left = box.right - PENCIL_PX - base.left;
			// Hidden while that end of the tab is scrolled out of the strip
			if (box.right - PENCIL_PX < strip.left - 1 || box.right > strip.right + 1) {
				setPencil(null);
				return;
			}
			setPencil({ left, top: box.top - base.top, height: box.height - 2 });
		};
		place();
		scroller.addEventListener('scroll', place, { passive: true });
		const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place);
		observer?.observe(scroller);
		return () => {
			scroller.removeEventListener('scroll', place);
			observer?.disconnect();
		};
	}, [activeId, calendars]);
	// Fade the edges where tabs are scrolled out of view
	const [fade, setFade] = useState({ start: false, end: false });

	// The strip starts at the very left (the first calendar left-aligned). It scrolls only as
	// far as needed to keep the selected tab in view: after a pick or a new calendar, and also
	// after a reload, a term switch, Back or a resize that would hide it. Fades show where
	// tabs are scrolled away.
	useEffect(() => {
		const scroller = scrollerRef.current;
		if (!scroller) {
			return;
		}
		const updateFade = () => {
			const max = scroller.scrollWidth - scroller.clientWidth;
			setFade({ start: scroller.scrollLeft > 1, end: scroller.scrollLeft < max - 1 });
		};
		const revealSelected = () => {
			const selected = scroller.querySelector<HTMLElement>('.cal-tabs__item--selected');
			if (selected) {
				// Measured against the scroller (position: relative, so it is the offset parent)
				const left = selected.offsetLeft - 16;
				const right = selected.offsetLeft + selected.offsetWidth + 16;
				if (left < scroller.scrollLeft) {
					scroller.scrollLeft = Math.max(0, left);
				} else if (right > scroller.scrollLeft + scroller.clientWidth) {
					scroller.scrollLeft = right - scroller.clientWidth;
				}
			}
			updateFade();
		};
		revealSelected();
		scroller.addEventListener('scroll', updateFade, { passive: true });
		const observer =
			typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(revealSelected);
		observer?.observe(scroller);
		return () => {
			scroller.removeEventListener('scroll', updateFade);
			observer?.disconnect();
		};
	}, [activeId, calendars]);

	// A plain mouse wheel scrolls the line sideways while it overflows (trackpads already do)
	useEffect(() => {
		const scroller = scrollerRef.current;
		if (!scroller) {
			return;
		}
		const onWheel = (event: WheelEvent) => {
			const overflows = scroller.scrollWidth > scroller.clientWidth;
			if (!overflows || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) {
				return;
			}
			event.preventDefault();
			scroller.scrollLeft += event.deltaY;
		};
		scroller.addEventListener('wheel', onWheel, { passive: false });
		return () => scroller.removeEventListener('wheel', onWheel);
	}, []);

	// Arrows (and Home/End) move focus between tabs; Enter or Space opens one (manual
	// activation, since opening a calendar loads its courses)
	const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
		const tabs = Array.from(
			scrollerRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? []
		);
		const index = tabs.indexOf(event.currentTarget);
		const next = {
			ArrowRight: tabs[(index + 1) % tabs.length],
			ArrowLeft: tabs[(index - 1 + tabs.length) % tabs.length],
			Home: tabs[0],
			End: tabs[tabs.length - 1],
		}[event.key];
		if (next) {
			event.preventDefault();
			next.focus();
		}
	};

	return (
		<nav ref={navRef} className='cal-tabs' aria-label='Calendars'>
			<div
				ref={scrollerRef}
				role='tablist'
				aria-label='Calendars'
				className={`cal-tabs__scroller ${fade.start ? 'cal-tabs__scroller--fade-start' : ''} ${fade.end ? 'cal-tabs__scroller--fade-end' : ''}`}
			>
				{calendars.map((calendar) => {
					const selected = calendar.id === activeId;
					return (
						<span
							key={calendar.id}
							role='presentation'
							className={`cal-tabs__item ${selected ? 'cal-tabs__item--selected' : ''}`}
						>
							<button
								type='button'
								role='tab'
								id={`cal-tab-${calendar.id}`}
								aria-selected={selected}
								tabIndex={selected || (activeId === null && calendar === calendars[0]) ? 0 : -1}
								className='cal-tab'
								onClick={() => onSelect(calendar)}
								onKeyDown={onTabKeyDown}
								title={calendar.name}
							>
								<span className='cal-tab__label'>{calendar.name}</span>
							</button>
						</span>
					);
				})}
			</div>
			{selectedCalendar && pencil && (
				// Edit sits on the selected tab, like a browser tab's close button
				<button
					type='button'
					className='cal-tab__pencil'
					style={{ left: pencil.left, top: pencil.top, height: pencil.height }}
					aria-label={`Rename, duplicate or delete "${selectedCalendar.name}"`}
					title='Edit calendar'
					onClick={() => onEdit(selectedCalendar)}
				>
					<PencilIcon className='h-3 w-3' aria-hidden='true' />
				</button>
			)}
			<button
				type='button'
				className='cal-tabs__add'
				aria-label='New calendar'
				title='New calendar'
				onClick={onCreate}
			>
				<PlusIcon className='h-4 w-4' aria-hidden='true' />
			</button>
		</nav>
	);
};
