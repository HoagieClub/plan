export interface RecentSearchesSlice {
	recentSearches: string[];
	addRecentSearch: (query: string) => void;
	clearRecentSearches: () => void;
	// Reads the saved list (call once on mount, so the server and first client render agree)
	loadRecentSearches: () => void;
}

export const RECENT_SEARCHES_MAX = 5;

// Newest first, at most five; the same query in another case replaces the older one
export function computeAddRecentSearch(current: string[], query: string): string[] {
	const trimmed = query.trim().slice(0, 120);
	if (!trimmed) {
		return current;
	}
	const lower = trimmed.toLowerCase();
	return [trimmed, ...current.filter((item) => item.toLowerCase() !== lower)].slice(
		0,
		RECENT_SEARCHES_MAX
	);
}

// Saved per search box (calendar, dashboard) in this browser; storage errors (private mode,
// blocked storage) just mean the list is not remembered
export function readRecentSearches(key: string): string[] {
	try {
		const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
		return Array.isArray(parsed)
			? parsed
					.filter((item): item is string => typeof item === 'string' && item.trim() !== '')
					.slice(0, RECENT_SEARCHES_MAX)
			: [];
	} catch {
		return [];
	}
}

export function writeRecentSearches(key: string, searches: string[]): void {
	try {
		if (searches.length === 0) {
			localStorage.removeItem(key);
		} else {
			localStorage.setItem(key, JSON.stringify(searches));
		}
	} catch {
		// Not remembered; the list still works for this visit
	}
}

/** The recent-searches part of a zustand store, remembered under `key`. */
export function recentSearchesActions(
	key: string,
	set: (fn: (state: RecentSearchesSlice) => Partial<RecentSearchesSlice>) => void
): Omit<RecentSearchesSlice, 'recentSearches'> {
	return {
		addRecentSearch: (query) =>
			set((state) => {
				const recentSearches = computeAddRecentSearch(state.recentSearches, query);
				writeRecentSearches(key, recentSearches);
				return { recentSearches };
			}),
		clearRecentSearches: () =>
			set(() => {
				writeRecentSearches(key, []);
				return { recentSearches: [] };
			}),
		loadRecentSearches: () => set(() => ({ recentSearches: readRecentSearches(key) })),
	};
}
