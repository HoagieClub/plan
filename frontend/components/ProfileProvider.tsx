'use client';

import { createContext, type ReactNode, useContext, useEffect } from 'react';

import useUserSlice from '@/store/userSlice';
import type { Profile } from '@/types';

// The profile the server fetched for this request, or null (logged out, expired token, backend
// down): then the Nav fetches it in the browser, as before.
// It travels by context, never through the store: the zustand store is one module-level object
// on the server, shared by every request, so writing a profile into it there could show one
// user's profile to another.
const InitialProfileContext = createContext<Profile | null>(null);

export function ProfileProvider({
	profile,
	children,
}: {
	profile: Profile | null;
	children: ReactNode;
}) {
	// After mount, so the server render and the hydrating render read the same (context) value
	useEffect(() => {
		if (profile && !useUserSlice.getState().profile.netId) {
			useUserSlice.setState({ profile });
		}
	}, [profile]);

	return (
		<InitialProfileContext.Provider value={profile}>{children}</InitialProfileContext.Provider>
	);
}

export const useInitialProfile = () => useContext(InitialProfileContext);

// The store's profile once it has one, else the server's: lets a page render its real content
// in the server HTML instead of a skeleton until the browser has fetched the profile
export function useProfile(): Profile {
	const stored = useUserSlice((state) => state.profile);
	const initial = useInitialProfile();
	return stored.netId || !initial ? stored : initial;
}
