'use client';

// Shows a failed calendar save: "Log in" when the session expired, else Reload / Dismiss (the failed change is already rolled back).
import { type FC } from 'react';

import { loginUrl } from '@/services/requestFailure';
import useCalendarStore from '@/store/calendarSlice';
import { useFilterStore } from '@/store/filterSlice';

export const CalendarSaveAlert: FC = () => {
	const saveError = useCalendarStore((state) => state.saveError);
	const setSaveError = useCalendarStore((state) => state.setSaveError);
	const loadCourses = useCalendarStore((state) => state.loadCourses);
	const termFilter = useFilterStore((state) => state.termFilter);

	if (!saveError) {
		return null;
	}

	return (
		<div
			role='alert'
			// Over the page, not in its flow: a failed save never pushes the calendar down
			// (which made the page scroll and moved the grid under the pointer). Bottom left:
			// clear of the nav links and the tabs, and of the undo snackbar (bottom right)
			className='fixed bottom-4 left-4 z-50 flex w-[min(calc(100vw-2rem),36rem)] flex-wrap items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900 shadow-md'
		>
			<span className='min-w-0 flex-1'>{saveError.message}</span>
			{saveError.sessionExpired ? (
				<>
					<a
						href={loginUrl()}
						className='rounded-md bg-red-800 px-3 py-1 text-sm font-semibold text-white hover:bg-red-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#093e70]'
					>
						Log in
					</a>
					{/* It comes back on the next change while the login is expired */}
					<button
						type='button'
						onClick={() => setSaveError(null)}
						className='rounded-md px-2 py-1 text-sm text-red-900 hover:bg-red-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#093e70]'
					>
						Dismiss
					</button>
				</>
			) : (
				<>
					<button
						type='button'
						onClick={() => {
							setSaveError(null);
							if (saveError.retry) {
								saveError.retry();
							} else if (termFilter) {
								void loadCourses(termFilter);
							}
						}}
						className='rounded-md bg-red-800 px-3 py-1 text-sm font-semibold text-white hover:bg-red-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#093e70]'
					>
						{saveError.fromSearch ? 'Try again' : 'Reload calendar'}
					</button>
					<button
						type='button'
						onClick={() => setSaveError(null)}
						className='rounded-md px-2 py-1 text-sm text-red-900 hover:bg-red-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#093e70]'
					>
						Dismiss
					</button>
				</>
			)}
		</div>
	);
};
