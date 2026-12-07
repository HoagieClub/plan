import type { CSSProperties, ReactNode } from 'react';
import { useEffect, useMemo } from 'react';

import { SortableContext } from '@dnd-kit/sortable';
import { AcademicCapIcon, CloudArrowUpIcon } from '@heroicons/react/20/solid';
import { Pane } from 'evergreen-ui';
import { List, useDynamicRowHeight, useListRef } from 'react-window';

import { DASHBOARD_COLUMN_HEIGHT } from '@/app/dashboard/constants';
import { VirtualRow } from '@/app/dashboard/VirtualRow';
import type { CustomRowProps } from '@/app/dashboard/VirtualRow';
import containerStyles from '@/components/Container/Container.module.css';
import { DroppableContainer } from '@/components/DashboardDroppableContainer';
import { Search } from '@/components/Search';
import { ButtonWidget } from '@/components/Widgets/Widget';
import { useHydrated } from '@/hooks/useHydrated';
import type { Course } from '@/types';

import type { UniqueIdentifier } from '@dnd-kit/core';

const staticRectSortingStrategy = () => {
	return {
		x: 0,
		y: 0,
		scaleX: 1,
		scaleY: 1,
	};
};

const containerGridHeight = DASHBOARD_COLUMN_HEIGHT;
const searchGridHeight = '85vh';

type RowPropsWithoutHeight = Omit<CustomRowProps, 'dynamicRowHeight'>;

// The virtual list of search results, with its row-height tracking (browser only)
function SearchList({
	listRef,
	rowCount,
	rowProps,
}: {
	listRef: ReturnType<typeof useListRef>;
	rowCount: number;
	rowProps: RowPropsWithoutHeight;
}) {
	const dynamicRowHeight = useDynamicRowHeight({
		defaultRowHeight: 120,
	});
	const rowPropsWithHeight: CustomRowProps = useMemo(
		() => ({ ...rowProps, dynamicRowHeight }),
		[rowProps, dynamicRowHeight]
	);

	return (
		<List<CustomRowProps>
			listRef={listRef}
			/* match the searchGridHeight since it is expressed with vh units */
			defaultHeight={parseInt(searchGridHeight) * (window.innerHeight / 100)}
			rowCount={rowCount}
			rowHeight={dynamicRowHeight}
			overscanCount={5}
			rowComponent={VirtualRow}
			rowProps={rowPropsWithHeight}
		/>
	);
}

type Props = {
	searchResultsId: UniqueIdentifier;
	items: UniqueIdentifier[];
	staticSearchResults: Course[];
	enabledCourseIds: Set<UniqueIdentifier>;
	handle: boolean;
	wrapperStyle: () => CSSProperties;
	searchWrapperStyle: () => CSSProperties;
	containerStyle?: CSSProperties;
	scrollable?: boolean;
	openUploadModal: () => void;
	openAlmostCompletedMinorsModal: () => void;
	uploadModal: ReactNode;
	notification: ReactNode;
	almostCompletedModal: ReactNode;
};

export function DashboardSearchResults({
	searchResultsId,
	items,
	staticSearchResults,
	enabledCourseIds,
	handle,
	wrapperStyle,
	searchWrapperStyle,
	containerStyle,
	scrollable,
	openUploadModal,
	openAlmostCompletedMinorsModal,
	uploadModal,
	notification,
	almostCompletedModal,
}: Props) {
	const hydrated = useHydrated();

	// A new result list (a search, a requirement's Search Courses, a Sort change) opens at its
	// top, not where the previous list was scrolled to
	const listRef = useListRef(null);
	useEffect(() => {
		const list = listRef.current?.element;
		if (!list) {
			return;
		}
		list.scrollTop = 0;
		const box = list.closest('ul');
		if (box) {
			box.scrollTop = 0;
		}
	}, [listRef, staticSearchResults]);

	const rowRendererProps: RowPropsWithoutHeight = useMemo(
		() => ({
			staticSearchResults,
			enabledCourseIds,
			handle,
			wrapperStyle,
			searchWrapperStyle,
		}),
		[staticSearchResults, enabledCourseIds, handle, wrapperStyle, searchWrapperStyle]
	);

	return (
		<div
			className={containerStyles.searchColumn}
			style={{
				display: 'flex',
				flexDirection: 'column',
				height: containerGridHeight,
			}}
		>
			<div className='mt-2.1 mx-[0.5vw] my-[1vh] -mb-0.5'>
				<Pane
					display='flex'
					alignItems='center'
					justifyContent='center'
					cursor='pointer'
					onClick={openUploadModal}
				>
					<ButtonWidget
						text='Import Courses From Transcript'
						icon={<CloudArrowUpIcon className='h-5 w-5' />}
						onClick={() => openUploadModal()}
					/>
				</Pane>
				{uploadModal}
				{notification}
				{almostCompletedModal}
				<div className='mt-2'>
					<ButtonWidget
						text='Almost Completed Minors'
						icon={<AcademicCapIcon className='h-5 w-5' />}
						onClick={() => openAlmostCompletedMinorsModal()}
					/>
				</div>
			</div>
			<DroppableContainer
				key={searchResultsId}
				id={searchResultsId}
				label={<Search />}
				columns={1}
				items={items}
				scrollable={scrollable}
				style={containerStyle}
				height={searchGridHeight}
				listInside
			>
				<SortableContext items={items} strategy={staticRectSortingStrategy}>
					{/* After hydration: react-window's row heights need ResizeObserver, which the server
					    lacks. The results are empty on first load, so the server HTML loses nothing */}
					{hydrated && (
						<SearchList
							listRef={listRef}
							rowCount={staticSearchResults.length}
							rowProps={rowRendererProps}
						/>
					)}
				</SortableContext>
			</DroppableContainer>
		</div>
	);
}
