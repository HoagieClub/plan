'use client';

import { useEffect } from 'react';

// A render error in one page shows this instead of a blank page; the nav stays (layout.tsx)
export default function Error({ error, reset }: { error: Error; reset: () => void }) {
	useEffect(() => {
		console.error(error);
	}, [error]);

	return (
		<main
			id='main'
			className='flex flex-col items-center justify-center px-6 py-24 text-center text-slate-900'
		>
			<h1 className='text-3xl font-bold text-slate-900'>Something went wrong</h1>
			<p className='mt-3 text-slate-700'>This page hit an error. Try again, or reload the page.</p>
			<div className='mt-6 flex gap-3'>
				<button
					type='button'
					onClick={reset}
					className='rounded-md bg-[#2952cc] px-4 py-2 font-semibold text-white hover:bg-[#1f3d99]'
				>
					Try again
				</button>
				<button
					type='button'
					onClick={() => window.location.reload()}
					className='rounded-md border border-slate-300 px-4 py-2 font-semibold text-slate-800 hover:bg-slate-100'
				>
					Reload
				</button>
			</div>
		</main>
	);
}
