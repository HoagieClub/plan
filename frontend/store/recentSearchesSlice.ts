import { readAccountItem, writeAccountItem } from '@/utils/accountStorage';

export interface RecentSearchesSlice {
	recentSearches: string[];
	addRecentSearch: (query: string) => void;
	clearRecentSearches: () => void;
	// Reads the saved list (call once on mount, so the server and first client render agree)
	loadRecentSearches: () => void;
}

export const RECENT_SEARCHES_MAX = 5;

// Two searches are the same when they differ only in case or spacing ("COS 126", "cos126")
const sameSearchKey = (query: string) => query.replace(/\s+/g, '').toLowerCase();

// Newest first, at most five; the same query in another case or spacing replaces the older one.
// A search typed on from the newest one ("MAT", then "MAT 20", then "MAT 202") replaces it, so
// half-typed prefixes do not push real searches out of the five.
export function computeAddRecentSearch(current: string[], query: string): string[] {
	// Runs of spaces or tabs are kept as one space
	const trimmed = query.trim().replace(/\s+/g, ' ').slice(0, 120);
	if (!trimmed) {
		return current;
	}
	const key = sameSearchKey(trimmed);
	const [newest, ...older] = current;
	const rest = newest !== undefined && key.startsWith(sameSearchKey(newest)) ? older : current;
	return [trimmed, ...rest.filter((item) => sameSearchKey(item) !== key)].slice(
		0,
		RECENT_SEARCHES_MAX
	);
}

function parseRecentSearches(raw: string | null): string[] {
	try {
		const parsed: unknown = JSON.parse(raw ?? '[]');
		return Array.isArray(parsed)
			? parsed
					.filter((item): item is string => typeof item === 'string' && item.trim() !== '')
					.slice(0, RECENT_SEARCHES_MAX)
			: [];
	} catch {
		return [];
	}
}

// Saved per search box (calendar, dashboard) and per signed-in account in this browser; a list
// saved before lists were per account moves to the first account that reads it. Storage errors
// (private mode, blocked storage) just mean the list is not remembered.
export function readRecentSearches(key: string): string[] {
	return parseRecentSearches(readAccountItem(key));
}

function writeRecentSearches(key: string, searches: string[]): void {
	writeAccountItem(key, searches.length === 0 ? null : JSON.stringify(searches));
}

/** The recent-searches part of a zustand store, remembered under `key` (per account). */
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
