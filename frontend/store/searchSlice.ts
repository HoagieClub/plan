import { create } from 'zustand';

import type { Course } from '@/types';

import { recentSearchesActions, type RecentSearchesSlice } from './recentSearchesSlice';

// A requirement's "Search Courses" list: shown in place of a search, under a chip with its name;
// the dashboard filters and Sort apply to it (Search.tsx)
export interface RequirementSearch {
	name: string;
	courses: Course[];
	// The server cut the list short (a group heading's first 500 courses)
	truncated?: boolean;
}

interface SearchStoreState extends RecentSearchesSlice {
	searchResults: Course[];
	requirementSearch: RequirementSearch | null;
	setRequirementSearch: (search: RequirementSearch | null) => void;
	setSearchResults: (results: Course[]) => void;
	error: string | null;
	setError: (error: string | null) => void;
	loading: boolean;
	setLoading: (loading: boolean) => void;
}

const useSearchStore = create<SearchStoreState>((set) => ({
	searchResults: [],
	requirementSearch: null,
	setRequirementSearch: (search) => set({ requirementSearch: search }),
	recentSearches: [],
	error: null,
	loading: false,
	setSearchResults: (results) => set({ searchResults: results }),
	setError: (error) => set({ error }),
	setLoading: (loading) => set({ loading }),
	...recentSearchesActions('hoagieplan.recentSearches.dashboard', set),
}));

export default useSearchStore;
