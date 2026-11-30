// Classifies failed requests (dashboard save and load) so the UI can show them (401 or a login redirect = session expired).

export type RequestFailure = {
	/** HTTP status, or null when the request never got a response (offline, timeout). */
	status: number | null;
	/** The login session expired (401, or a redirect to the login page). */
	sessionExpired: boolean;
};

const isLoginRedirect = (r: Pick<Response, 'redirected' | 'url'>) =>
	r.redirected && /\/auth\/login/.test(r.url);

export function classifyFailure(status: number | null, redirectedToLogin = false): RequestFailure {
	return { status, sessionExpired: status === 401 || redirectedToLogin };
}

export function failureFromResponse(response: Pick<Response, 'status' | 'redirected' | 'url'>) {
	return classifyFailure(response.status, isLoginRedirect(response));
}

export function isFailedResponse(response: Pick<Response, 'ok' | 'redirected' | 'url'>): boolean {
	return !response.ok || isLoginRedirect(response);
}

export const SESSION_EXPIRED_MESSAGE = 'Your session expired. Log in again to save changes.';

export function loginUrl(returnTo = '/calendar'): string {
	return `/auth/login?connection=Princeton-CAS&returnTo=${encodeURIComponent(returnTo)}`;
}
