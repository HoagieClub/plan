import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { EMPTY_TIME_DAY_FILTER, type TimeDayFilterValue } from '@/utils/scheduleFilters';
import { terms } from '@/utils/terms';

interface FilterState {
	termFilter: string;
	distributionFilters: string[];
	levelFilter: string[];
	gradingFilter: string[];
	// Time-of-day and weekday window (see utils/scheduleFilters.ts). Course Planner only:
	// dashboard search never reads it, and it is not persisted (see partialize below).
	timeDayFilter: TimeDayFilterValue;
	// Only show courses that fit around the active calendar's committed classes
	fitsScheduleFilter: boolean;
	showPopup: boolean;
	setTermFilter: (term: string) => void;
	setDistributionFilters: (distribution: string[]) => void;
	setLevelFilter: (level: string[]) => void;
	setGradingFilter: (grading: string[]) => void;
	setTimeDayFilter: (value: TimeDayFilterValue) => void;
	setFitsScheduleFilter: (fits: boolean) => void;
	setFilters: (filter: {
		termFilter: string;
		distributionFilters: string[];
		levelFilter: string[];
		gradingFilter: string[];
	}) => void;
	setShowPopup: (show: boolean) => void;
	resetFilters: () => void;
	areFiltersEmpty: (filter) => boolean;
}

// What survives a reload: term, distribution, level and grading (and the setters, which
// JSON drops). Time/day and fits-schedule reset on refresh (decided for PLAN-12): a filter
// forgotten from an earlier visit would silently hide courses from every search. The filter
// modal's open state is never persisted (an open modal must not reopen on load).
export function persistedFilters<
	T extends { timeDayFilter: unknown; fitsScheduleFilter: unknown; showPopup: unknown },
>({
	timeDayFilter: _time,
	fitsScheduleFilter: _fits,
	showPopup: _popup,
	...rest
}: T): Omit<T, 'timeDayFilter' | 'fitsScheduleFilter' | 'showPopup'> {
	return rest;
}

export const useFilterStore = create<FilterState>()(
	persist(
		(set) => ({
			termFilter: Object.values(terms)[0] ?? '',
			distributionFilters: [],
			levelFilter: [],
			gradingFilter: [],
			timeDayFilter: EMPTY_TIME_DAY_FILTER,
			fitsScheduleFilter: false,
			showPopup: false,
			setTermFilter: (term) => {
				set({ termFilter: term });
			},
			setDistributionFilters: (distribution) => set({ distributionFilters: distribution }),
			setLevelFilter: (level) => set({ levelFilter: level }),
			setGradingFilter: (grading) => set({ gradingFilter: grading }),
			setTimeDayFilter: (value) => set({ timeDayFilter: value }),
			setFitsScheduleFilter: (fits) => set({ fitsScheduleFilter: fits }),
			setFilters: (filter) =>
				set({
					termFilter: filter.termFilter,
					distributionFilters: filter.distributionFilters,
					levelFilter: filter.levelFilter,
					gradingFilter: filter.gradingFilter,
				}),
			setShowPopup: (show) => set({ showPopup: show }),
			// TODO: Do we need a reset filters function?
			resetFilters: () =>
				set({
					termFilter: '',
					distributionFilters: [],
					levelFilter: [],
					gradingFilter: [],
					timeDayFilter: EMPTY_TIME_DAY_FILTER,
					fitsScheduleFilter: false,
				}),
			areFiltersEmpty: (filter) =>
				filter.termFilter === '' &&
				filter.distributionFilters.length === 0 &&
				filter.levelFilter.length === 0 &&
				filter.gradingFilter.length === 0,
		}),
		{
			name: 'filter-settings',
			partialize: persistedFilters,
		}
	)
);
