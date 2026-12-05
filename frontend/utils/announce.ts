// One polite live region for results of actions that change nothing at the focus ("Added
// COS 226", "Deleted calendar Plan B", "12 courses"), so screen readers hear them (WCAG 4.1.3)
let region: HTMLElement | null = null;

// The empty region, made once. Called at app start (LiveRegionMount), because some screen
// readers miss a message put in a live region that was added to the page with it
export function mountAnnouncer(): HTMLElement | null {
	if (typeof document === 'undefined') {
		return null;
	}
	if (!region || !region.isConnected) {
		region = document.createElement('div');
		region.setAttribute('role', 'status');
		region.setAttribute('aria-live', 'polite');
		region.className = 'sr-only';
		document.body.appendChild(region);
	}
	return region;
}

export function announce(message: string): void {
	const target = mountAnnouncer();
	if (!target) {
		return;
	}
	// Cleared first, so the same message twice is announced twice
	target.textContent = '';
	window.setTimeout(() => {
		target.textContent = message;
	}, 50);
}
