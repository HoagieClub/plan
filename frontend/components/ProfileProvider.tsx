'use client';

import { createContext, type ReactNode, use, useContext, useEffect } from 'react';

import { type User } from '@auth0/nextjs-auth0/types';

import useUserSlice from '@/store/userSlice';
import type { Profile } from '@/types';

// The profile the server is fetching for this request, as a promise: the layout does not wait
// for it, so the page's HTML starts at once and only what needs the profile waits (useProfile,
// inside a Suspense boundary). It resolves to null when the server could not get it (logged
// out, expired token, backend down): then it is fetched in the browser, as before.
// It travels by context, never through the store: the zustand store is one module-level object
// on the server, shared by every request, so writing a profile into it there could show one
// user's profile to another.
const InitialProfileContext = createContext<Promise<Profile | null> | null>(null);

export function ProfileProvider({
	profile,
	user,
	children,
}: {
	profile: Promise<Profile | null>;
	user: User | null;
	children: ReactNode;
}) {
	// After mount, so the server render and the hydrating render read the same (context) value
	useEffect(() => {
		let current = true;
		void profile.then((serverProfile) => {
			if (!current) {
				return;
			}
			if (serverProfile) {
				if (!useUserSlice.getState().profile.netId) {
					useUserSlice.setState({ profile: serverProfile });
				}
			} else if (user) {
				void useUserSlice.getState().fetchAndUpdateProfile(user);
			}
		});
		return () => {
			current = false;
		};
	}, [profile, user]);

	return (
		<InitialProfileContext.Provider value={profile}>{children}</InitialProfileContext.Provider>
	);
}

// The store's profile once it has one, else the server's. Suspends until the server's arrives,
// so call it under a <Suspense> (its fallback shows meanwhile): the page's content then streams
// into the server HTML instead of waiting for the browser to fetch the profile
export function useProfile(): Profile {
	const stored = useUserSlice((state) => state.profile);
	const pending = useContext(InitialProfileContext);
	if (stored.netId || !pending) {
		return stored;
	}
	return use(pending) ?? stored;
}
