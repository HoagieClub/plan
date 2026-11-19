// One polite live region for results of actions that change nothing at the focus ("Added
// COS 226", "Deleted calendar Plan B", "12 courses"), so screen readers hear them (WCAG 4.1.3)
let region: HTMLElement | null = null;

export function announce(message: string): void {
	if (typeof document === 'undefined') {
		return;
	}
	if (!region || !region.isConnected) {
		region = document.createElement('div');
		region.setAttribute('role', 'status');
		region.setAttribute('aria-live', 'polite');
		region.className = 'sr-only';
		document.body.appendChild(region);
	}
	// Cleared first, so the same message twice is announced twice
	region.textContent = '';
	const target = region;
	window.setTimeout(() => {
		target.textContent = message;
	}, 50);
}
