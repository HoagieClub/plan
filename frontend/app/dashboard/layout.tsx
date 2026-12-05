import type { ReactNode } from 'react';

import type { Metadata } from 'next';

// The page itself is a client component, so its title is set here
export const metadata: Metadata = { title: 'Graduation Requirements · Plan by Hoagie' };

export default function DashboardLayout({ children }: { children: ReactNode }) {
	return children;
}
