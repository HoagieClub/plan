import { useSyncExternalStore } from 'react';

const noopSubscribe = () => () => {};

// false on the server and during hydration, true after: for browser-only pieces (portals,
// ResizeObserver) inside components that are rendered on the server
export const useHydrated = () =>
	useSyncExternalStore(
		noopSubscribe,
		() => true,
		() => false
	);
