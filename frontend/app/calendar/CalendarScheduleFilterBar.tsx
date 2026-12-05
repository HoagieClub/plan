import { type FC } from 'react';

import { ScheduleFilterChips } from '@/components/TimeDayFilter/TimeDayFilter';
import useCalendarStore from '@/store/calendarSlice';
import { useFilterStore } from '@/store/filterSlice';
import { resultCountText } from '@/utils/searchResults';

export interface SearchResultMeta {
	count: number;
	// Set when the backend capped a filter-only search
	total?: number;
	truncated?: boolean;
	// "Fits my week" was on but the server could not check the calendar, so these results are unfiltered
	fitCheckFailed?: boolean;
	// Matches left out because they are already on the calendar
	alreadyAdded?: number;
}

interface CalendarScheduleFilterBarProps {
	meta: SearchResultMeta | null;
	// The last search failed (shown in place of the count until the next search)
	searchFailed?: boolean;
	onRetry?: () => void;
}

// "Fits my week" toggle, time/day chips and the result count
export const CalendarScheduleFilterBar: FC<CalendarScheduleFilterBarProps> = ({
	meta,
	searchFailed = false,
	onRetry,
}) => {
	const timeDayFilter = useFilterStore((state) => state.timeDayFilter);
	const setTimeDayFilter = useFilterStore((state) => state.setTimeDayFilter);
	const fitsScheduleFilter = useFilterStore((state) => state.fitsScheduleFilter);
	const setFitsScheduleFilter = useFilterStore((state) => state.setFitsScheduleFilter);
	const activeCalendarName = useCalendarStore((state) => state.activeCalendarName);
	const loading = useCalendarStore((state) => state.loading);

	// Every search that ran says how many it found, "0 courses" included (meta is null otherwise)
	const countText = meta
		? resultCountText(meta.count, meta.total, meta.truncated, meta.alreadyAdded)
		: null;
	const capped = Boolean(meta?.truncated && meta.total);
	// The full count text when it is cut off (and, when capped, how to see the rest)
	const countTitle =
		countText && capped ? `${countText}. Add search text or a filter to see the rest` : countText;

	return (
		<div className='mt-2 flex flex-col gap-1.5'>
			{/* "Fits my week" filters the results (the badge toggles sit on the results' sort row) */}
			<div className='flex items-center justify-between gap-2'>
				<ToggleChip
					label='Fits my week'
					pressed={fitsScheduleFilter}
					onChange={setFitsScheduleFilter}
					disabled={!activeCalendarName}
					title={
						activeCalendarName
							? `Only show courses that fit around the classes on "${activeCalendarName}"`
							: 'Loading your calendar'
					}
				/>
				{/* The count gives way (truncates, full text in its title) before the chip ever wraps.
				    One live region that stays mounted, so "Search failed" is announced like the count */}
				<span className='flex min-w-0' aria-live='polite'>
					{searchFailed && !loading ? (
						<span className='min-w-0 truncate whitespace-nowrap text-xs text-red-700'>
							Search failed ·{' '}
							<button
								type='button'
								className='font-semibold underline underline-offset-2 hover:text-red-900'
								onClick={onRetry}
							>
								Try again
							</button>
						</span>
					) : (
						<span
							className='min-w-0 truncate whitespace-nowrap text-xs text-gray-600'
							title={loading ? undefined : (countTitle ?? undefined)}
						>
							{loading ? 'Searching…' : countText}
						</span>
					)}
				</span>
			</div>
			{fitsScheduleFilter && meta?.fitCheckFailed && (
				// Neutral, not an error: the results are still useful, just not filtered
				<p className='m-0 text-xs text-gray-600' role='status'>
					Couldn&apos;t check your calendar, showing all courses.
				</p>
			)}
			<ScheduleFilterChips value={timeDayFilter} onChange={setTimeDayFilter} />
		</div>
	);
};

// "Fits my week": an on/off toggle (aria-pressed) in the app blue, filled when on
const ToggleChip: FC<{
	label: string;
	pressed: boolean;
	onChange: (pressed: boolean) => void;
	disabled?: boolean;
	title?: string;
}> = ({ label, pressed, onChange, disabled = false, title }) => (
	<button
		type='button'
		aria-pressed={pressed}
		onClick={() => onChange(!pressed)}
		disabled={disabled}
		title={title}
		className={`inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1 disabled:opacity-50 motion-reduce:transition-none ${pressed ? 'border-blue-600 bg-blue-600 text-white' : 'border-blue-600 bg-white text-blue-700 hover:bg-blue-50'}`}
	>
		{pressed && (
			<span aria-hidden='true' className='text-[10px] leading-none'>
				✓
			</span>
		)}
		{label}
	</button>
);
