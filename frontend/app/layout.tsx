/**
 * @overview Root layout component for the Hoagie Plan app. Styles apply to all children.
 *
 * Copyright © 2021-2025 Hoagie Club and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree or at https://github.com/hoagieclub/plan/LICENSE.
 *
 * Permission is granted under the MIT License to use, copy, modify, merge, publish, distribute, sublicense,
 * and/or sell copies of the software. This software is provided "as-is", without warranty of any kind.
 */

// @ts-ignore
import './globals.css';
// @ts-ignore
import '@/lib/hoagie-ui/Theme/theme.css';

import { type ReactNode, type JSX } from 'react';

import { Auth0Provider } from '@auth0/nextjs-auth0';
import { type SessionData, type User } from '@auth0/nextjs-auth0/types';
import { Analytics } from '@vercel/analytics/react';
import { SpeedInsights } from '@vercel/speed-insights/next';
import { Poppins } from 'next/font/google';

import { LiveRegionMount } from '@/components/LiveRegionMount';
import { MuiTheme } from '@/components/MuiTheme';
import { ProfileProvider } from '@/components/ProfileProvider';
import { Toaster } from '@/components/ui/toaster';
import { auth0 } from '@/lib/auth0';
import { Layout } from '@/lib/hoagie-ui/Layout';
import { Nav } from '@/lib/hoagie-ui/Nav';
import { Theme } from '@/lib/hoagie-ui/Theme';
import { toProfile } from '@/services/userService';
import type { Profile } from '@/types';

const poppins = Poppins({
	weight: ['400', '500', '600', '700'],
	subsets: ['latin'],
	display: 'optional', // prevents font-swap CLS; uses fallback permanently on uncached visits
	variable: '--font-poppins',
});

import type { Metadata } from 'next';

export const metadata: Metadata = {
	title: 'Plan by Hoagie',
	description: 'Academic planning, reimagined.',
	// manifest: 'manifest.json',
};

/**
 * The user's profile, fetched here so pages that need it (the dashboard) stream their content
 * into the server HTML instead of a skeleton until the browser has fetched it. Null, leaving
 * the fetch to the browser as before, when there is no session, the access token has expired,
 * or the backend fails or is slow.
 *
 * The token is used only while valid and never refreshed here: a Server Component cannot save
 * cookies, so a refresh would be lost (and redone on every page), and with refresh-token
 * rotation it would use up the stored refresh token, logging the user out.
 */
async function fetchServerProfile(session: SessionData | null): Promise<Profile | null> {
	const tokenSet = session?.tokenSet;
	// 30s margin: the token must still be valid when the backend checks it
	if (!tokenSet?.accessToken || tokenSet.expiresAt <= Date.now() / 1000 + 30) {
		return null;
	}
	try {
		const response = await fetch(`${process.env.BACKEND}/profile/get_user/`, {
			headers: { Authorization: `Bearer ${tokenSet.accessToken}` },
			cache: 'no-store',
			// ponytail: fixed 1.5s cap; the browser fetch takes over past it
			signal: AbortSignal.timeout(1500),
		});
		if (!response.ok) {
			return null;
		}
		return toProfile(session.user, (await response.json()) as Profile);
	} catch {
		return null;
	}
}

/**
 * Content Component
 * Fetches user data renders the main layout.
 *
 * @param children - The child components to render within the layout.
 * @returns JSX Element representing the content area.
 */
async function Content({ children }: { children: ReactNode }): Promise<JSX.Element> {
	// Server-side fetch
	const session = await auth0.getSession();
	const user: User | null = session?.user;
	// Not awaited: the HTML starts without waiting for the backend; what needs the profile waits
	// for it (ProfileProvider)
	const profile = fetchServerProfile(session);

	const tabs = [
		{ title: 'About', href: '/about' },
		{ title: 'Graduation Requirements', href: '/dashboard' },
		{ title: 'Course Planner', href: '/calendar' },
		{ title: 'Contact', href: '/contact' },
	];

	return (
		<Auth0Provider user={user}>
			<ProfileProvider profile={profile} user={user}>
				<Theme palette='plan'>
					<MuiTheme>
						<Layout>
							{/* height 58px = Nav's 6px header strip + 52px nav bar.
					    Inline style avoids ui-box CSS-in-JS timing: if Evergreen styles load after first paint,
					    Nav shrinks from auto-height to 58px and shifts `main` — this wrapper prevents that. */}
							<div style={{ height: '58px', overflow: 'visible' }}>
								<Nav name='plan' tabs={tabs} user={user} />
							</div>
							{children}
							<Toaster />
							<LiveRegionMount />
						</Layout>
					</MuiTheme>
				</Theme>
			</ProfileProvider>
		</Auth0Provider>
	);
}

/**
 * RootLayout server side
 * Wraps the entire application with necessary providers and layouts.
 * Since Content maintains its own state, we need to pass it down as a client component prop.
 *
 * @param children - The child components to render within the layout.
 * @returns JSX Element representing the root HTML structure.
 */
export default async function RootLayout({ children }: { children: ReactNode }) {
	return (
		// suppressHydrationWarning: extensions (LastPass, Grammarly) add attributes to <html> before
		// React loads. It covers this element's own attributes only, not the page inside it
		<html
			lang='en'
			className={`bg-white ${poppins.className} ${poppins.variable}`}
			suppressHydrationWarning
		>
			{/* Background to match up-scroll */}
			<body className='antialiased'>
				{/* Uncomment this to see components re-render. Used for debugging. */}
				{/* <script src='https://unpkg.com/react-scan/dist/auto.global.js' /> */}

				<Content>{children}</Content>
				<Analytics />
				<SpeedInsights />
			</body>
		</html>
	);
}
