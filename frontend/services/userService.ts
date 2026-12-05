import type { MajorMinorType, Profile } from '@/types';

import type { User } from '@auth0/nextjs-auth0/types';

// The app's profile from the Auth0 user and the backend's custom user (backend values win).
// Throws when the custom user is missing, as before: callers then keep the empty profile
export function toProfile(userProfile: User, user: Profile | null): Profile {
	const [firstName = '', lastName = ''] = (userProfile.name || '').split(' ');
	const netId = userProfile.nickname || '';
	const email = userProfile.sub.split('|')[2] || '';

	const defaultMajor: MajorMinorType = {
		code: 'Undeclared',
		name: 'Undeclared',
	};

	return {
		firstName: user.firstName || firstName,
		lastName: user.lastName || lastName,
		classYear: user.classYear || new Date().getFullYear() + 1,
		major: user.major || defaultMajor,
		minors: user.minors || [],
		certificates: user.certificates || [],
		netId: user.netId || netId,
		universityId: user.universityId || '',
		email: user.email || email,
		department: user.department || 'Undeclared',
		timeFormat24h: user.timeFormat24h || false,
		themeDarkMode: user.themeDarkMode || false,
	};
}

const GET_USER_URL = '/api/hoagie/profile/get_user';
const UPDATE_PROFILE_URL = '/api/hoagie/profile/update';

// Fetch user profile from the backend
export async function fetchCustomUser(): Promise<Profile | null> {
	try {
		const response = await fetch(GET_USER_URL);

		if (!response.ok) {
			if (response.status === 401) {
				console.error('User not authenticated.');
				return null;
			}
			if (response.status === 404) {
				console.error('User profile not found.');
				return null;
			}
			throw new Error(`Error fetching CustomUser: ${response.statusText}`);
		}

		const data = await response.json();
		return data as Profile;
	} catch (error) {
		console.error('Error fetching CustomUser:', error);
		return null;
	}
}

// Update user profile. Throws if the request fails so callers do not treat a failed save as saved.
export async function updateUserProfile(updatedProfile: Profile): Promise<Profile | null> {
	const response = await fetch(UPDATE_PROFILE_URL, {
		method: 'POST',
		body: JSON.stringify(updatedProfile),
	});

	if (!response.ok) {
		throw new Error(`Failed to update profile: ${response.status}`);
	}
	return null;
}
