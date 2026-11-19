import { useEffect, useMemo, type FC } from 'react';

import { Virtuoso } from 'react-virtuoso';

import { SortSelect } from '@/components/SortSelect';
import { useTermCommittedMeetings } from '@/store/calendarSlice';
import { useSearchCardPrefs } from '@/store/searchCardPrefsSlice';
import { useSortStore } from '@/store/sortSlice';
import type { Course, SearchResults } from '@/types';
import { type CourseFit, evaluateCourseFit } from '@/utils/calendarConflicts';
import { SHOW_DISTRIBUTION_BADGE } from '@/utils/distributionAreas';
import { groupByFit } from '@/utils/searchResults';
import { effectiveSortOrder, hasAnyRating, sortCourses } from '@/utils/sortCourses';

import CalendarSearchItem from './CalendarSearchItem';

/**
 * Up to this many results render as plain DOM, so the search box can be exactly as tall as
 * its results (react-virtuoso needs a fixed height and draws nothing in a box sized by its
 * content). Above it the list is virtualized and the box fills the space left in the sidebar.
 */
export const VIRTUALIZE_AFTER = 100;

// One row of the list: a course card, or (with "Fits my week" on) the divider before the
// courses that clash
type Row = { kind: 'course'; course: Course; fit?: CourseFit } | { kind: 'divider'; count: number };

// 4px between course cards: connected, but each still reads as its own card
const ResultRow: FC<{ row: Row }> = ({ row }) =>
	row.kind === 'divider' ? (
		<p className='mx-2 mb-1 mt-2 flex items-center gap-2 text-xs font-medium text-slate-600'>
			<span aria-hidden='true' className='h-px flex-1 bg-slate-300' />
			{row.count} {row.count === 1 ? 'clashes' : 'clash'} with your week
			<span aria-hidden='true' className='h-px flex-1 bg-slate-300' />
		</p>
	) : (
		<div className='mb-1'>
			<CalendarSearchItem course={row.course} fit={row.fit} showFitNote={Boolean(row.fit)} />
		</div>
	);

const rowKey = (row: Row) => (row.kind === 'divider' ? 'clash-divider' : row.course.guid);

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
const SearchCardBadgeToggles: FC = () => {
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

type CalendarSearchResultsProps = SearchResults & {
	// "Fits my week" is on: fitting courses first, then the clashing ones, each with a note
	fitMode?: boolean;
	// With fitMode: the matches left out because they are already on the calendar
	alreadyOn?: string[];
};

const CalendarSearchResults: FC<CalendarSearchResultsProps> = ({
	courses = [],
	fitMode = false,
	alreadyOn = [],
}) => {
	const sortOrder = useSortStore((state) => state.sortOrder);
	const hasRatings = useMemo(() => hasAnyRating(courses), [courses]);
	const sortedCourses = useMemo(
		() => sortCourses(courses, effectiveSortOrder(sortOrder, hasRatings)),
		[courses, sortOrder, hasRatings]
	);
	// The results are all of one term; checked against that term's committed classes
	const committed = useTermCommittedMeetings(courses[0]?.guid.slice(0, 4) ?? '');
	const rows = useMemo((): Row[] => {
		if (!fitMode) {
			return sortedCourses.map((course) => ({ kind: 'course', course }));
		}
		const fits = new Map(
			sortedCourses.map((course) => [course.guid, evaluateCourseFit(course, committed)])
		);
		const { fitting, clashing } = groupByFit(
			sortedCourses,
			(course) => fits.get(course.guid)?.status ?? 'unknown'
		);
		const toRow = (course: Course): Row => ({
			kind: 'course',
			course,
			fit: fits.get(course.guid),
		});
		return [
			...fitting.map(toRow),
			...(clashing.length > 0 ? [{ kind: 'divider', count: clashing.length } as const] : []),
			...clashing.map(toRow),
		];
	}, [fitMode, sortedCourses, committed]);
	const virtualize = sortedCourses.length > VIRTUALIZE_AFTER;

	return (
		<div className='flex min-h-0 flex-col' style={virtualize ? { height: '100%' } : undefined}>
			{fitMode && alreadyOn.length > 0 && (
				<p
					className='m-0 shrink-0 truncate px-3 pt-2 text-xs text-gray-600'
					title={alreadyOn.join(', ')}
				>
					Already on your week: {alreadyOn.join(', ')}
				</p>
			)}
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
					data={rows}
					computeItemKey={(_, row) => rowKey(row)}
					itemContent={(_, row) => <ResultRow row={row} />}
				/>
			) : (
				<div className='visible-scrollbar min-h-0 overflow-y-auto pt-1'>
					{rows.map((row) => (
						<ResultRow key={rowKey(row)} row={row} />
					))}
				</div>
			)}
		</div>
	);
};

export default CalendarSearchResults;
