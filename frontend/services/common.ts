export enum HttpRequestType {
	GET = 'GET',
	POST = 'POST',
	PUT = 'PUT',
	DELETE = 'DELETE',
}

// Browsers cap keepalive request bodies at 64KB in total
const KEEPALIVE_MAX_BYTES = 60_000;

export function buildRequest(
	method: HttpRequestType,
	headers?: object,
	body?: object
): RequestInit {
	const text = body ? JSON.stringify(body) : undefined;
	return {
		method,
		headers: { 'Content-Type': 'application/json', ...headers },
		...(text !== undefined && { body: text }),
		// A save sent just before the page reloads or closes still reaches the server
		...(method !== HttpRequestType.GET &&
			(text?.length ?? 0) < KEEPALIVE_MAX_BYTES && { keepalive: true }),
	};
}
