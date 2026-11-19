import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { DEFAULT_SORT_ORDER, normalizeStoredSortOrder, type SortOrder } from '@/utils/sortCourses';

interface SortState {
	sortOrder: SortOrder;
	setSortOrder: (order: SortOrder) => void;
}

// Shared by the dashboard and calendar search results. Kept in sessionStorage so the
// choice survives navigation and reloads within a tab but starts fresh in a new session.
export const useSortStore = create<SortState>()(
	persist(
		(set) => ({
			sortOrder: DEFAULT_SORT_ORDER,
			setSortOrder: (order) => set({ sortOrder: order }),
		}),
		{
			name: 'search-sort',
			storage: createJSONStorage(() => sessionStorage),
			partialize: (state) => ({ sortOrder: state.sortOrder }),
			// Ignore anything unexpected in storage instead of trusting it. Values from before
			// the rename ('relevance', 'code') fall back to the default, 'courseNumber'.
			merge: (persisted, current) => {
				const stored = (persisted as { sortOrder?: unknown } | undefined)?.sortOrder;
				return { ...current, sortOrder: normalizeStoredSortOrder(stored) };
			},
		}
	)
);
