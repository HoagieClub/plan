'use client';

// The selected term's calendars as underline tabs (a scrolling tablist); only the selected
// tab has the edit pencil. "+" sits outside the scroller.
import { type FC, type KeyboardEvent, useEffect, useRef, useState } from 'react';

import { PencilIcon, PlusIcon } from '@heroicons/react/20/solid';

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
	// Fade the edges where tabs are scrolled out of view
	const [fade, setFade] = useState({ start: false, end: false });

	// The strip starts scrolled to the very left (the first calendar left-aligned), whichever
	// tab is selected. It only scrolls to the selected tab when the user picks or
	// creates one that is out of view. Fades show where tabs are scrolled away.
	const shownActiveId = useRef<string | null>(null);
	useEffect(() => {
		const scroller = scrollerRef.current;
		if (!scroller) {
			return;
		}
		const updateFade = () => {
			const max = scroller.scrollWidth - scroller.clientWidth;
			setFade({ start: scroller.scrollLeft > 1, end: scroller.scrollLeft < max - 1 });
		};
		// A change of the selected tab after the first one shown is the user's doing
		const userSwitched = shownActiveId.current !== null && shownActiveId.current !== activeId;
		shownActiveId.current = activeId;
		if (userSwitched) {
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
		}
		updateFade();
		scroller.addEventListener('scroll', updateFade, { passive: true });
		const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(updateFade);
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
		<nav className='cal-tabs' aria-label='Calendars'>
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
							className={`cal-tabs__item ${selected ? 'cal-tabs__item--selected' : ''}`}
						>
							<button
								type='button'
								role='tab'
								aria-selected={selected}
								tabIndex={selected || (activeId === null && calendar === calendars[0]) ? 0 : -1}
								className='cal-tab'
								onClick={() => onSelect(calendar)}
								onKeyDown={onTabKeyDown}
								title={calendar.name}
							>
								{calendar.name}
							</button>
							{selected && (
								// Edit sits on the selected tab, like a browser tab's close button
								<button
									type='button'
									className='cal-tab__pencil'
									aria-label={`Rename, duplicate or delete "${calendar.name}"`}
									title='Edit calendar'
									onClick={() => onEdit(calendar)}
								>
									<PencilIcon className='h-3 w-3' aria-hidden='true' />
								</button>
							)}
						</span>
					);
				})}
			</div>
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
