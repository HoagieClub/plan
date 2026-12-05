import type { ReactNode } from 'react';

import type { Metadata } from 'next';

// The page itself is a client component, so its title is set here
export const metadata: Metadata = { title: 'About · Plan by Hoagie' };

export default function AboutLayout({ children }: { children: ReactNode }) {
	return children;
}
