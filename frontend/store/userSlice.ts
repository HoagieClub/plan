'use client';

import { useEffect } from 'react';

import { type User } from '@auth0/nextjs-auth0/types';
import { create } from 'zustand';

import { fetchCustomUser, toProfile } from '@/services/userService';
import type { Profile, UserState } from '@/types';
import { setStorageAccount } from '@/utils/accountStorage';

async function mapUserProfileToProfile(userProfile: User): Promise<Profile> {
	if (!userProfile) {
		throw new Error('UserProfile is null or undefined.');
	}
	return toProfile(userProfile, await fetchCustomUser());
}

const useUserSlice = create<UserState>((set) => ({
	profile: {
		firstName: '',
		lastName: '',
		major: undefined,
		minors: [],
		certificates: [],
		classYear: undefined,
		netId: '',
		universityId: '',
		email: '',
		department: '',
		themeDarkMode: false,
		timeFormat24h: false,
	},
	academicPlan: {},
	updateProfile: (updates: Partial<Profile>) =>
		set((state) => ({ profile: { ...state.profile, ...updates } })),
	updateRequirements: async () => {
		try {
			const response = await fetch(`/api/hoagie/update_requirements`, {
				cache: 'no-store',
			});
			const data = await response.json();
			set({ academicPlan: data }); // sets academicPlan in the store
			return data;
		} catch (error) {
			console.error('Failed to update requirements:', error);
			return null;
		}
	},
	fetchAndUpdateProfile: async (userProfile) => {
		if (!userProfile) {
			console.warn('fetchAndUpdateProfile called with undefined userProfile.');
			return;
		}

		try {
			const profile = await mapUserProfileToProfile(userProfile);
			set(() => ({ profile }));
		} catch (error) {
			console.error('Failed to fetch and update user profile:', error);
		}
	},
}));

// Values saved in this browser (recent searches, last-open calendar) are kept per account
useUserSlice.subscribe((state) => setStorageAccount(state.profile.netId ?? ''));

export const useFetchUserProfile = (userProfile) => {
	const fetchAndUpdateProfile = useUserSlice((state) => state.fetchAndUpdateProfile);

	useEffect(() => {
		if (userProfile) {
			fetchAndUpdateProfile(userProfile);
		}
	}, [userProfile, fetchAndUpdateProfile]);
};

export default useUserSlice;
