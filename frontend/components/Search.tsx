import type { ChangeEvent, FC, KeyboardEvent } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';

import { MagnifyingGlassIcon } from '@heroicons/react/20/solid';
import { AdjustmentsHorizontalIcon } from '@heroicons/react/24/outline';
import {
	Autocomplete,
	AutocompleteOption,
	Button,
	Checkbox,
	FormControl,
	FormLabel,
	ListItemContent,
} from '@mui/joy';
import { LRUCache } from 'typescript-lru-cache';

import containerStyles from '@/components/Container/Container.module.css';
import { RecentSearches } from '@/components/RecentSearches';
import { SortSelect } from '@/components/SortSelect';
import { useDashboardFilterStore } from '@/store/filterSlice';
import useSearchStore from '@/store/searchSlice';
import useUserSlice from '@/store/userSlice';
import type { Course, Filter } from '@/types';
import { announce } from '@/utils/announce';
import { distributionAreas, distributionAreasInverse } from '@/utils/distributionAreas';
import { grading } from '@/utils/grading';
import { levels } from '@/utils/levels';
import { filterRequirementCourses } from '@/utils/requirementCourses';
import { requirementCountText } from '@/utils/searchResults';
import { hasAnyRating } from '@/utils/sortCourses';
import { terms, termsInverse } from '@/utils/terms';

import { FilterPanel } from './Modal';

const searchCache = new LRUCache<string, Course[]>({
	maxSize: 50,
	entryExpirationTimeInMS: 1000 * 60 * 60 * 24,
});

export const Search: FC = () => {
	// Input value for the search box, updated immediately on user input
	const [inputValue, setInputValue] = useState<string>('');
	// Query used for triggering searches, updated after debounce
	const [query, setQuery] = useState<string>('');
	// The latest search (stale answers are dropped) and its filters (for the cache key)
	const searchSeqRef = useRef(0);
	const lastFilterRef = useRef<Filter | null>(null);
	const timerRef = useRef<number>(undefined);
	const {
		setSearchResults,
		searchResults,
		addRecentSearch,
		recentSearches,
		setError,
		setLoading,
		clearRecentSearches,
	} = useSearchStore((state) => ({
		setSearchResults: state.setSearchResults,
		searchResults: state.searchResults,
		addRecentSearch: state.addRecentSearch,
		clearRecentSearches: state.clearRecentSearches,
		recentSearches: state.recentSearches,
		setError: state.setError,
		setLoading: state.setLoading,
	}));
	// A requirement's Search Courses list, shown instead of a search until the user types, picks
	// a recent search or clears its chip
	const requirementSearch = useSearchStore((state) => state.requirementSearch);
	const setRequirementSearch = useSearchStore((state) => state.setRequirementSearch);
	const inputRef = useRef<HTMLInputElement>(null);
	// A new requirement list empties the box: its chip names what is listed
	useEffect(() => {
		if (requirementSearch) {
			clearTimeout(timerRef.current);
			setInputValue('');
			setQuery('');
		}
	}, [requirementSearch]);
	// The signed-in account's recent searches saved in this browser, read after mount (none in
	// the server render) and again if the account changes
	const netId = useUserSlice((state) => state.profile.netId);
	useEffect(() => {
		useSearchStore.getState().loadRecentSearches();
		// This search's own saved filters (the Course Planner keeps separate ones)
		void useDashboardFilterStore.persist.rehydrate();
	}, [netId]);

	const {
		distributionFilters,
		gradingFilter,
		levelFilter,
		termFilter,
		setDistributionFilters,
		setGradingFilter,
		setLevelFilter,
		setTermFilter,
	} = useDashboardFilterStore();

	const [showPopup, setShowPopup] = useState<boolean>(false);
	const [localDistributionFilters, setLocalDistributionFilters] = useState<string[]>([]);
	const [localGradingFilter, setLocalGradingFilter] = useState<string[]>([]);
	const [localLevelFilter, setLocalLevelFilter] = useState<string[]>([]);
	const [localTermFilter, setLocalTermFilter] = useState<string>('');

	const areFiltersActive = () => {
		return (
			distributionFilters.length > 0 ||
			levelFilter.length > 0 ||
			gradingFilter.length > 0 ||
			termFilter !== ''
		);
	};

	useEffect(() => {
		setSearchResults(searchResults);
	}, [searchResults, setSearchResults]);

	// Sort is not part of the request: the dashboard sorts the full list itself (Canvas), which
	// also orders a requirement's course list, which never came from a search
	function buildQuery(searchQuery: string, filter: Filter): string {
		let queryString = `course=${encodeURIComponent(searchQuery)}`;
		if (filter.termFilter) {
			queryString += `&term=${encodeURIComponent(filter.termFilter)}`;
		}
		if (filter.distributionFilters.length > 0) {
			queryString += `&distribution=${filter.distributionFilters.join(',')}`;
		}
		if (filter.levelFilter.length > 0) {
			queryString += `&level=${filter.levelFilter.map(encodeURIComponent).join(',')}`;
		}
		if (filter.gradingFilter.length > 0) {
			queryString += `&grading=${filter.gradingFilter.map(encodeURIComponent).join(',')}`;
		}
		return queryString;
	}

	const search = useCallback(
		async (searchQuery: string, filter: Filter) => {
			// Only the latest search may show its results (an older, slower answer is dropped)
			const seq = ++searchSeqRef.current;
			// Text-free searches return nothing here (time/day filters are Planner-only)
			if (!searchQuery.trim()) {
				setSearchResults([]);
				return;
			}
			setLoading(true);
			try {
				const queryString = buildQuery(searchQuery, filter);
				lastFilterRef.current = filter;

				const response = await fetch(`/api/hoagie/search?${queryString}`);
				if (seq !== searchSeqRef.current) {
					return;
				}

				if (response.ok) {
					const data: { courses: Course[] } = await response.json();
					if (seq !== searchSeqRef.current) {
						return;
					}
					setSearchResults(data.courses);
					announce(data.courses.length === 1 ? '1 course' : `${data.courses.length} courses`);
					if (data.courses.length > 0) {
						addRecentSearch(searchQuery);
						// Keyed by the whole request: text, term and every filter
						searchCache.set(queryString, data.courses);
					}
				} else {
					setError(`Server returned ${response.status}: ${response.statusText}`);
				}
			} catch (err: unknown) {
				const errorMessage =
					err instanceof Error ? err.message : 'There was an error fetching courses.';
				setError(errorMessage);
			} finally {
				if (seq === searchSeqRef.current) {
					setLoading(false);
				}
			}
		},
		[addRecentSearch, setError, setLoading, setSearchResults]
	);

	function retrieveCachedSearch(search: string): void {
		setRequirementSearch(null);
		setInputValue(search);
		setQuery(search);
		addRecentSearch(search);
		const filter = lastFilterRef.current;
		const cached = filter ? searchCache.get(buildQuery(search, filter)) : undefined;
		if (cached) {
			setSearchResults(cached);
		}
	}

	useEffect(() => {
		const filters = {
			termFilter,
			distributionFilters,
			levelFilter,
			gradingFilter,
		};

		// A requirement's list: the filters apply to it here (Sort is applied by the dashboard)
		if (requirementSearch) {
			searchSeqRef.current += 1;
			setLoading(false);
			const shown = filterRequirementCourses(requirementSearch.courses, filters);
			setSearchResults(shown);
			// The same words as the chip ("500 or more courses" for a capped list), or the note
			// shown under it when the filters hide the whole list
			announce(
				shown.length === 0 && requirementSearch.courses.length > 0
					? 'No courses match these filters.'
					: requirementCountText(
							shown.length,
							requirementSearch.courses.length,
							requirementSearch.truncated
						).long
			);
			return;
		}

		const doSearch = async () => {
			await search(query || '', filters);
		};

		void doSearch();
	}, [
		query,
		termFilter,
		distributionFilters,
		levelFilter,
		gradingFilter,
		search,
		requirementSearch,
		setLoading,
		setSearchResults,
	]);

	// Leaves the requirement's list for a normal search (an empty box shows nothing)
	const clearRequirementSearch = () => {
		setRequirementSearch(null);
		inputRef.current?.focus();
	};

	const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
		const value = event.target.value;
		setInputValue(value);
		// Typing leaves a requirement's list: the typed text is searched as usual
		if (requirementSearch) {
			setRequirementSearch(null);
		}
		if (timerRef.current) {
			clearTimeout(timerRef.current);
		}

		timerRef.current = window.setTimeout(() => {
			setQuery(value);
		}, 500);
	};

	const handleSave = useCallback(() => {
		setDistributionFilters(localDistributionFilters);
		setLevelFilter(localLevelFilter);
		setGradingFilter(localGradingFilter);
		setTermFilter(localTermFilter);
		setShowPopup(false);
	}, [
		localDistributionFilters,
		localLevelFilter,
		localGradingFilter,
		localTermFilter,
		setDistributionFilters,
		setLevelFilter,
		setGradingFilter,
		setShowPopup,
		setTermFilter,
	]);

	const handleReset = useCallback(() => {
		setLocalLevelFilter([]);
		setLocalTermFilter('');
		setLocalGradingFilter([]);
		setLocalDistributionFilters([]);
	}, []);

	const handleCancel = useCallback(() => {
		setLocalLevelFilter(useDashboardFilterStore.getState().levelFilter);
		setLocalTermFilter(useDashboardFilterStore.getState().termFilter);
		setLocalGradingFilter(useDashboardFilterStore.getState().gradingFilter);
		setLocalDistributionFilters(useDashboardFilterStore.getState().distributionFilters);
		setShowPopup(false);
	}, [setShowPopup]);
	// Only while focus is in the filter panel: it sits beside the page, so Enter in the search box
	// or on a semester must not save it
	const handleFilterKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
		// Enter on a button (Cancel, Reset) does that button's job, not Save
		if (event.key === 'Enter' && event.target instanceof HTMLButtonElement) {
			return;
		}
		if (event.key === 'Enter') {
			event.preventDefault();
			event.stopPropagation();
			handleSave();
		} else if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			handleCancel();
		}
	};
	const settingsButtonRef = useRef<HTMLButtonElement>(null);
	const filterPanelAnchor = useCallback(
		() => settingsButtonRef.current?.closest(`.${containerStyles.searchColumn}`),
		[]
	);

	const handleAdjustmentsClick = (event) => {
		event.stopPropagation();
		// The panel leaves this button usable: a second click closes it, as Cancel
		if (showPopup) {
			handleCancel();
			return;
		}
		// Start from the saved filters (they can come back from storage after mount)
		const saved = useDashboardFilterStore.getState();
		setLocalLevelFilter(saved.levelFilter);
		setLocalTermFilter(saved.termFilter);
		setLocalGradingFilter(saved.gradingFilter);
		setLocalDistributionFilters(saved.distributionFilters);
		setShowPopup(true);
	};

	const handleLocalLevelFilterChange = (level) => {
		if (localLevelFilter.includes(level)) {
			setLocalLevelFilter(localLevelFilter.filter((item) => item !== level));
		} else {
			setLocalLevelFilter([...localLevelFilter, level]);
		}
	};

	const handleLocalGradingFilterChange = (grading) => {
		if (localGradingFilter.includes(grading)) {
			setLocalGradingFilter(localGradingFilter.filter((item) => item !== grading));
		} else {
			setLocalGradingFilter([...localGradingFilter, grading]);
		}
	};

	const handleDistributionChange = (_: unknown, newDistribution: string[] | null) => {
		if (!newDistribution) {
			setLocalDistributionFilters([]);
			return;
		}

		const uniqueDistributions = newDistribution
			.filter((distribution) => distributionAreas[distribution] !== undefined)
			.map((distribution) => distributionAreas[distribution ?? ''] ?? '');

		setLocalDistributionFilters(uniqueDistributions);
	};

	const modalContent = showPopup ? (
		<FilterPanel getAnchor={filterPanelAnchor} onKeyDown={handleFilterKeyDown}>
			<div className='grid grid-cols-1 gap-6'>
				<FormControl>
					<FormLabel>Offered in</FormLabel>
					<Autocomplete
						multiple={false}
						autoHighlight
						options={Object.keys(terms)}
						placeholder='Any term'
						variant='soft'
						slotProps={{
							listbox: {
								disablePortal: true,
								// Whole options only: eight 36px rows below the list's 6px top padding
								// (the default 320px cut the ninth in half)
								sx: { maxHeight: 'calc(8 * 36px + 6px)' },
							},
						}}
						// null, never undefined: undefined made the Autocomplete switch from
						// uncontrolled to controlled (stress #56)
						value={termsInverse[localTermFilter] ?? null}
						isOptionEqualToValue={(option, value) => value === '' || option === value}
						onChange={(event, newTermName: string | null) => {
							event.stopPropagation();
							setLocalTermFilter(terms[newTermName ?? ''] ?? '');
						}}
						getOptionLabel={(option) => option.toString()}
						renderOption={(props, option) => (
							<AutocompleteOption {...props} key={option}>
								<ListItemContent>{option}</ListItemContent>
							</AutocompleteOption>
						)}
					/>
				</FormControl>
				<FormControl>
					<FormLabel>Distribution area</FormLabel>
					<Autocomplete
						multiple={true}
						autoHighlight
						options={Object.keys(distributionAreas).filter(Boolean)}
						placeholder='Distribution area'
						variant='soft'
						slotProps={{
							listbox: {
								disablePortal: true,
							},
						}}
						value={localDistributionFilters.map(
							(distribution) => distributionAreasInverse[distribution]
						)}
						isOptionEqualToValue={(option, value) => value === '' || option === value}
						onChange={(event, newDistributions: string[] | null) => {
							event.stopPropagation();
							handleDistributionChange(event, newDistributions);
						}}
						getOptionLabel={(option) => {
							return option ? option.toString() : '';
						}}
						renderOption={(props, option) => (
							<AutocompleteOption {...props} key={option}>
								<ListItemContent>{option}</ListItemContent>
							</AutocompleteOption>
						)}
					/>
				</FormControl>
				<div role='group' aria-labelledby='course-level-filter-label'>
					<FormLabel id='course-level-filter-label' component='div'>
						Course level
					</FormLabel>
					<div className='grid grid-cols-3'>
						{Object.keys(levels).map((level) => (
							<div key={level} className='mb-2 flex items-center'>
								<Checkbox
									size='sm'
									id={`level-${level}`}
									name='level'
									checked={localLevelFilter.includes(levels[level])}
									onChange={() => handleLocalLevelFilterChange(levels[level])}
								/>
								<label
									htmlFor={`level-${level}`}
									className='ml-2 text-sm font-medium text-gray-800'
								>
									{level}
								</label>
							</div>
						))}
					</div>
				</div>
				<div role='group' aria-labelledby='grading-filter-label'>
					<FormLabel id='grading-filter-label' component='div'>
						Allowed grading
					</FormLabel>
					<div className='grid grid-cols-3'>
						{grading.map((grading) => (
							<div key={grading} className='mb-2 flex items-center'>
								<Checkbox
									size='sm'
									id={`grading-${grading}`}
									name='grading'
									checked={localGradingFilter.includes(grading)}
									onChange={() => handleLocalGradingFilterChange(grading)}
								/>
								<label
									htmlFor={`grading-${grading}`}
									className='ml-2 text-sm font-medium text-gray-800'
								>
									{grading}
								</label>
							</div>
						))}
					</div>
				</div>
			</div>
			<footer className='mt-auto pb-6 text-right'>
				<div className='mt-5 text-right'>
					<Button variant='soft' color='primary' onClick={handleSave} size='md'>
						Save
					</Button>
					<Button variant='soft' color='danger' onClick={handleReset} sx={{ ml: 2 }} size='md'>
						Reset
					</Button>
					<Button variant='soft' color='neutral' onClick={handleCancel} sx={{ ml: 2 }} size='md'>
						Cancel
					</Button>
				</div>
			</footer>
		</FilterPanel>
	) : null;

	// The requirement chip's count ("3", or "500+" for a capped list) and its words ("3
	// courses"), for the tooltip and accessible name
	const requirementCount = requirementCountText(
		searchResults.length,
		requirementSearch?.courses.length ?? 0,
		requirementSearch?.truncated
	);

	return (
		<>
			<div className='block w-full pr-3 text-left'>
				<label htmlFor='search' className='sr-only'>
					Search courses
				</label>
				<div className='relative mt-2 rounded-lg shadow-sm'>
					<div className='pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3'>
						<MagnifyingGlassIcon className='h-5 w-5 text-gray-400' aria-hidden='true' />
					</div>
					<input
						type='text'
						name='search'
						id='search'
						ref={inputRef}
						className='block w-full rounded-lg border border-gray-300 bg-white py-1.5 pl-10 pr-9 text-sm text-gray-900 shadow-sm focus:border-indigo-600 focus:ring-indigo-600'
						placeholder='Search courses'
						// The same cap the recent searches and the server use
						maxLength={120}
						autoComplete='off'
						value={inputValue}
						onChange={handleInputChange}
					/>
					<button
						type='button'
						className='group absolute inset-y-1 right-2 flex items-center justify-center rounded-md px-1 hover:bg-gray-100'
						ref={settingsButtonRef}
						onClick={handleAdjustmentsClick}
						aria-label='Adjust search settings'
						aria-expanded={showPopup}
					>
						<AdjustmentsHorizontalIcon
							className={`h-5 w-5 ${areFiltersActive() ? 'text-blue-500' : 'text-gray-400 group-hover:text-gray-500'}`}
							aria-hidden='true'
						/>
					</button>
				</div>
				{requirementSearch && (
					<div className='mt-1.5 flex min-w-0'>
						{/* "Name 3 ×": only the name is cut short; the full text is the tooltip and is read */}
						<span
							className='inline-flex min-w-0 max-w-full items-center gap-0.5 rounded-full border border-slate-300 bg-slate-100 py-0.5 pl-2.5 pr-0.5 text-xs text-slate-800'
							title={`${requirementSearch.name} · ${requirementCount.long}`}
						>
							<span className='sr-only'>{`${requirementSearch.name}, ${requirementCount.long}`}</span>
							<span className='truncate' aria-hidden='true'>
								{requirementSearch.name}
							</span>
							<span className='ml-1 shrink-0 font-semibold tabular-nums' aria-hidden='true'>
								{requirementCount.short}
							</span>
							<button
								type='button'
								className='flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-sm leading-none text-slate-600 hover:bg-slate-200 hover:text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600'
								aria-label={`Clear ${requirementSearch.name} list`}
								onClick={clearRequirementSearch}
							>
								<span aria-hidden='true'>×</span>
							</button>
						</span>
					</div>
				)}
				{/* A requirement's list that the filters hide entirely: say so, not a blank panel */}
				{requirementSearch &&
					requirementSearch.courses.length > 0 &&
					searchResults.length === 0 &&
					areFiltersActive() && (
						// Announced by the list's effect above (a live region that mounts with its text
						// is read unreliably). Reset removes this note, so focus goes to the search box.
						<p className='mb-0 mt-1.5 text-xs text-slate-700'>
							No courses match these filters.{' '}
							<button
								type='button'
								className='font-semibold text-blue-700 underline underline-offset-2 hover:text-blue-900'
								onClick={() => {
									useDashboardFilterStore.getState().resetFilters();
									inputRef.current?.focus();
								}}
							>
								Reset filters
							</button>
						</p>
					)}
				{/* Only one sort option exists without ratings, so hide the control then. */}
				{searchResults.length > 1 && hasAnyRating(searchResults) && (
					<SortSelect className='mt-1.5' />
				)}
				<RecentSearches
					searches={recentSearches}
					onSearch={retrieveCachedSearch}
					onClear={clearRecentSearches}
				/>
			</div>
			{modalContent}
		</>
	);
};
