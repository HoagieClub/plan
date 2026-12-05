'use client';

import { useEffect } from 'react';

import { mountAnnouncer } from '@/utils/announce';

// Puts the app's empty polite live region on the page once it loads, so the first message
// announced later is heard
export function LiveRegionMount(): null {
	useEffect(() => {
		mountAnnouncer();
	}, []);
	return null;
}
