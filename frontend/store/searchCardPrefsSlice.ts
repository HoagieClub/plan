import { create } from 'zustand';
import { persist } from 'zustand/middleware';

// Whether calendar search cards show the rating badge (the toggle on the results' sort row); remembered
interface SearchCardPrefs {
	showRating: boolean;
	setShowRating: (show: boolean) => void;
}

export const useSearchCardPrefs = create<SearchCardPrefs>()(
	persist(
		(set) => ({
			showRating: true,
			setShowRating: (show) => set({ showRating: show }),
		}),
		{
			name: 'hoagieplan.searchCardBadges',
			// Rehydrated on mount (SearchCardBadgeToggles), so server and first render match
			skipHydration: true,
			version: 1,
			partialize: (state) => ({
				showRating: state.showRating,
			}),
			// Only a real boolean showRating is taken from storage; anything else stored (broken
			// values, or showDistribution from the removed distribution badge) is ignored
			migrate: (persisted) => persisted as SearchCardPrefs,
			merge: (persisted, current) => mergeSearchCardPrefs(persisted, current),
		}
	)
);

export function mergeSearchCardPrefs(
	persisted: unknown,
	current: SearchCardPrefs
): SearchCardPrefs {
	const stored = (persisted ?? {}) as Partial<Record<'showRating', unknown>>;
	return {
		...current,
		...(typeof stored.showRating === 'boolean' ? { showRating: stored.showRating } : {}),
	};
}
