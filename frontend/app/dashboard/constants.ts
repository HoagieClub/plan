export const SEARCH_RESULTS_ID = 'Search Results';

// Dashboard column height: window below the nav (58px: the Nav's 6px strip + 52px bar) minus
// padding. It stops at 440px, below which the page scrolls: windows down to about 510px tall
// (1280x569 included) fit without a page scroll. --viewport-height is 100svh where supported
// (globals.css), else 100vh, the fallback here too.
export const DASHBOARD_COLUMN_HEIGHT =
	'max(calc(var(--viewport-height, 100vh) - 58px - 1vh - 6px), 440px)';
