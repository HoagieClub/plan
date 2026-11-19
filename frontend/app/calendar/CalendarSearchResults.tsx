import { useEffect, useMemo, type FC } from 'react';

import { Virtuoso } from 'react-virtuoso';

import { SortSelect } from '@/components/SortSelect';
import { useSearchCardPrefs } from '@/store/searchCardPrefsSlice';
import { useSortStore } from '@/store/sortSlice';
import type { Course, SearchResults } from '@/types';
import { SHOW_DISTRIBUTION_BADGE } from '@/utils/distributionAreas';
import { effectiveSortOrder, hasAnyRating, sortCourses } from '@/utils/sortCourses';

import CalendarSearchItem from './CalendarSearchItem';

/**
 * Up to this many results render as plain DOM, so the search box can be exactly as tall as
 * its results (react-virtuoso needs a fixed height and draws nothing in a box sized by its
 * content). Above it the list is virtualized and the box fills the space left in the sidebar.
 */
export const VIRTUALIZE_AFTER = 100;

// 4px between course cards: connected, but each still reads as its own card
const ResultRow: FC<{ course: Course }> = ({ course }) => (
	<div className='mb-1'>
		<CalendarSearchItem course={course} />
	</div>
);

// A small, squarish on/off pill (like the course-number pill)
const BadgeToggle: FC<{
	label: string;
	title: string;
	pressed: boolean;
	onChange: (pressed: boolean) => void;
}> = ({ label, title, pressed, onChange }) => (
	<button
		type='button'
		aria-pressed={pressed}
		onClick={() => onChange(!pressed)}
		title={title}
		className={`inline-flex h-6 items-center rounded-md border px-2 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1 motion-reduce:transition-none ${pressed ? 'border-slate-700 bg-slate-700 text-white' : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'}`}
	>
		{label}
	</button>
);

// Which badges the result cards show (remembered)
export const SearchCardBadgeToggles: FC = () => {
	const showRating = useSearchCardPrefs((state) => state.showRating);
	const showDistribution = useSearchCardPrefs((state) => state.showDistribution);
	const setShowRating = useSearchCardPrefs((state) => state.setShowRating);
	const setShowDistribution = useSearchCardPrefs((state) => state.setShowDistribution);

	useEffect(() => {
		void useSearchCardPrefs.persist.rehydrate();
	}, []);

	return (
		<div className='flex items-center gap-1' role='group' aria-label='Show on result cards'>
			<BadgeToggle
				label='Rating'
				title='Show ratings on the result cards'
				pressed={showRating}
				onChange={setShowRating}
			/>
			{SHOW_DISTRIBUTION_BADGE && (
				<BadgeToggle
					label='Dist'
					title='Show distribution areas on the result cards'
					pressed={showDistribution}
					onChange={setShowDistribution}
				/>
			)}
		</div>
	);
};

const CalendarSearchResults: FC<SearchResults> = ({ courses = [] }) => {
	const sortOrder = useSortStore((state) => state.sortOrder);
	const hasRatings = useMemo(() => hasAnyRating(courses), [courses]);
	const sortedCourses = useMemo(
		() => sortCourses(courses, effectiveSortOrder(sortOrder, hasRatings)),
		[courses, sortOrder, hasRatings]
	);
	const virtualize = sortedCourses.length > VIRTUALIZE_AFTER;

	return (
		<div className='flex min-h-0 flex-col' style={virtualize ? { height: '100%' } : undefined}>
			{/* [Sort] [Rating]; sorting needs 2+ results and some ratings */}
			{courses.length > 0 && (
				<div className='flex shrink-0 items-center justify-between gap-2 px-2 py-1.5'>
					{courses.length > 1 && hasRatings ? <SortSelect compact /> : <span />}
					<SearchCardBadgeToggles />
				</div>
			)}
			{virtualize ? (
				<Virtuoso
					className='visible-scrollbar'
					style={{ flex: 1 }}
					data={sortedCourses}
					itemContent={(_, course) => <ResultRow course={course} />}
				/>
			) : (
				<div className='visible-scrollbar min-h-0 overflow-y-auto pt-1'>
					{sortedCourses.map((course) => (
						<ResultRow key={course.guid} course={course} />
					))}
				</div>
			)}
		</div>
	);
};

export default CalendarSearchResults;
