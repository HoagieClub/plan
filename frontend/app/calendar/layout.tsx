import type { ReactNode } from 'react';

import type { Metadata } from 'next';

// The page itself is a client component, so its title is set here
export const metadata: Metadata = { title: 'Course Planner · Plan by Hoagie' };

export default function CalendarLayout({ children }: { children: ReactNode }) {
	return children;
}
