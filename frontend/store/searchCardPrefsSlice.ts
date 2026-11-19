import { create } from 'zustand';
import { persist } from 'zustand/middleware';

// Which badges calendar search cards show (the toggles on the results' sort row); remembered
interface SearchCardPrefs {
	showRating: boolean;
	showDistribution: boolean;
	setShowRating: (show: boolean) => void;
	setShowDistribution: (show: boolean) => void;
}

export const useSearchCardPrefs = create<SearchCardPrefs>()(
	persist(
		(set) => ({
			showRating: true,
			showDistribution: true,
			setShowRating: (show) => set({ showRating: show }),
			setShowDistribution: (show) => set({ showDistribution: show }),
		}),
		{
			name: 'hoagieplan.searchCardBadges',
			// Rehydrated on mount (SearchCardBadgeToggles), so server and first render match
			skipHydration: true,
			partialize: (state) => ({
				showRating: state.showRating,
				showDistribution: state.showDistribution,
			}),
		}
	)
);
