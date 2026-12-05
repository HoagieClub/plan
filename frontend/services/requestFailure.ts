// Classifies failed requests (dashboard and calendar save and load) so the UI can show them (401 or a login redirect = session expired).

export type RequestFailure = {
	/** HTTP status, or null when the request never got a response (offline, timeout). */
	status: number | null;
	/** The login session expired (401, or a redirect to the login page). */
	sessionExpired: boolean;
};

export class RequestError extends Error {
	readonly failure: RequestFailure;

	constructor(failure: RequestFailure, message = 'Request failed') {
		super(message);
		this.name = 'RequestError';
		this.failure = failure;
	}
}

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

export function failureMessage(action: string, failure: RequestFailure | null): string {
	if (failure?.sessionExpired) {
		return SESSION_EXPIRED_MESSAGE;
	}
	if (!failure || failure.status === null) {
		return `Couldn't reach the server, so we couldn't ${action}. Check your connection and try again.`;
	}
	return `We couldn't ${action} (error ${failure.status}). Please try again.`;
}

export function loginUrl(returnTo = '/calendar'): string {
	return `/auth/login?connection=Princeton-CAS&returnTo=${encodeURIComponent(returnTo)}`;
}

// The last failure seen by the calendar services (read once by the caller that reacts)
let lastFailure: RequestFailure | null = null;

export function recordFailure(failure: RequestFailure) {
	lastFailure = failure;
}

export function takeLastFailure(): RequestFailure | null {
	const failure = lastFailure;
	lastFailure = null;
	return failure;
}

/** The failure carried by an error thrown by a service, else the last recorded one. */
export function failureOf(error: unknown): RequestFailure | null {
	if (error instanceof RequestError) {
		return error.failure;
	}
	return takeLastFailure();
}
