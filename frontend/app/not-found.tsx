import Link from 'next/link';

import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Page not found · Plan by Hoagie' };

// The app is light only: explicit colors, so the text never turns white in an OS dark mode
// (the default 404 inherited the dark theme's text color on a light page)
export default function NotFound() {
	return (
		<main
			id='main'
			className='flex flex-col items-center justify-center px-6 py-24 text-center text-slate-900'
		>
			<h1 className='text-3xl font-bold text-slate-900'>Page not found</h1>
			<p className='mt-3 text-slate-700'>This page doesn&apos;t exist.</p>
			<Link
				href='/'
				className='mt-6 rounded-md bg-[#2952cc] px-4 py-2 font-semibold text-white hover:bg-[#1f3d99]'
			>
				Back to HoagiePlan
			</Link>
		</main>
	);
}
