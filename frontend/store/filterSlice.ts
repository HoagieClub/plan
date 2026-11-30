import { create, type StateCreator } from 'zustand';
import { createJSONStorage, persist, type PersistOptions } from 'zustand/middleware';

import { readAccountItem, writeAccountItem } from '@/utils/accountStorage';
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

const isStringList = (value: unknown): value is string[] =>
	Array.isArray(value) && value.every((item) => typeof item === 'string');

/**
 * Stored filters back into the store: only a string term and string lists are taken; anything
 * else in storage (a showPopup or time filter saved by an older version, broken values) is
 * ignored, so old or corrupt data can neither crash the search nor reopen the dialog.
 */
export function mergePersistedFilters<T extends object>(persisted: unknown, current: T): T {
	const stored = (persisted ?? {}) as Record<string, unknown>;
	const merged = { ...current } as Record<string, unknown>;
	if (typeof stored.termFilter === 'string') {
		merged.termFilter = stored.termFilter;
	}
	for (const key of ['distributionFilters', 'levelFilter', 'gradingFilter']) {
		if (isStringList(stored[key])) {
			merged[key] = stored[key];
		}
	}
	return merged as T;
}

// How the filters are stored. The version is bumped when the stored shape changes. Filters
// saved before version 1 keep only their term, so lists picked before this release never narrow
// a search unseen; mergePersistedFilters then picks the valid parts.
export const FILTER_PERSIST_OPTIONS: PersistOptions<
	FilterState,
	Omit<FilterState, 'timeDayFilter' | 'fitsScheduleFilter' | 'showPopup'>
> = {
	name: 'filter-settings',
	version: 1,
	partialize: persistedFilters,
	migrate: (persisted, version) =>
		(version < 1
			? { termFilter: (persisted as { termFilter?: unknown } | null)?.termFilter }
			: persisted) as FilterState,
	merge: mergePersistedFilters,
};

// Filter state and setters; `termFilter` starts at `initialTerm`
function filterState(initialTerm: string): StateCreator<FilterState> {
	return (set) => ({
		termFilter: initialTerm,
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
	});
}

// The Course Planner's search filters (term, distribution, level, grading; see
// FILTER_PERSIST_OPTIONS). The Graduation Requirements search has its own store below.
export const useFilterStore = create<FilterState>()(
	persist(filterState(Object.values(terms)[0] ?? ''), FILTER_PERSIST_OPTIONS)
);

// The Graduation Requirements search's saved filters, per signed-in account (accountStorage),
// so setting them never changes the Course Planner's filters or term (decision Q5-A)
export const DASHBOARD_FILTER_KEY = 'hoagieplan.dashboardFilters';

/**
 * The dashboard's saved filters for the signed-in account. It starts with no filters, as on
 * preview: the planner's saved filters (filter-settings) are never read or copied here.
 */
export function readDashboardFilters(): string | null {
	return readAccountItem(DASHBOARD_FILTER_KEY, null);
}

export const DASHBOARD_FILTER_PERSIST_OPTIONS: typeof FILTER_PERSIST_OPTIONS = {
	...FILTER_PERSIST_OPTIONS,
	name: DASHBOARD_FILTER_KEY,
	storage: createJSONStorage(() => ({
		getItem: () => readDashboardFilters(),
		setItem: (_name, value) => writeAccountItem(DASHBOARD_FILTER_KEY, value),
		removeItem: () => writeAccountItem(DASHBOARD_FILTER_KEY, null),
	})),
	// Read once the account is known (components/Search.tsx), not at load
	skipHydration: true,
	// Merged into empty filters, not the current ones: when another account signs in within the
	// same page and has nothing saved, it starts empty instead of keeping the last account's
	merge: (persisted, current) =>
		mergePersistedFilters(persisted, {
			...current,
			termFilter: '',
			distributionFilters: [],
			levelFilter: [],
			gradingFilter: [],
		}),
};

export const useDashboardFilterStore = create<FilterState>()(
	persist(filterState(''), DASHBOARD_FILTER_PERSIST_OPTIONS)
);
