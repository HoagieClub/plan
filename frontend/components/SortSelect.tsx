import { useId, type FC } from 'react';

import { useSortStore } from '@/store/sortSlice';
import { SORT_ORDER_LABELS, SORT_ORDERS, isSortOrder } from '@/utils/sortCourses';

// Callers render this only when some result has a rating
interface SortSelectProps {
	className?: string;
}

/** Compact "Sort by" control bound to the shared search-results sort order. */
export const SortSelect: FC<SortSelectProps> = ({ className = '' }) => {
	const id = useId();
	const sortOrder = useSortStore((state) => state.sortOrder);
	const setSortOrder = useSortStore((state) => state.setSortOrder);

	return (
		<div className={`flex items-center justify-end gap-1.5 text-xs text-gray-600 ${className}`}>
			<label htmlFor={id} className='whitespace-nowrap font-medium'>
				Sort by
			</label>
			<select
				id={id}
				value={sortOrder}
				onChange={(event) => {
					const value = event.target.value;
					if (isSortOrder(value)) {
						setSortOrder(value);
					}
				}}
				// Keep pointer and keyboard events away from the surrounding drag-and-drop sensors.
				onPointerDown={(event) => event.stopPropagation()}
				onKeyDown={(event) => event.stopPropagation()}
				className='cursor-pointer rounded-md border border-gray-300 bg-white py-0.5 pl-2 pr-7 text-xs text-gray-900 focus:border-indigo-600 focus:ring-indigo-600'
			>
				{SORT_ORDERS.map((order) => (
					<option key={order} value={order}>
						{SORT_ORDER_LABELS[order]}
					</option>
				))}
			</select>
		</div>
	);
};
