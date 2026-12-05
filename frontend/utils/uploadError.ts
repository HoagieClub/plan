/**
 * The message to show for a failed transcript upload. The API proxy wraps the backend's body as
 * a string ({ error: '{"error": "No courses matched…"}' }), so the inner JSON is read for its
 * error or message; otherwise the text itself, else a generic message.
 */
export function uploadErrorMessage(responseData: unknown): string {
	const outer = (responseData ?? {}) as { error?: unknown; message?: unknown };
	const raw = outer.error ?? outer.message;
	if (typeof raw !== 'string' || raw.trim() === '') {
		return 'Upload failed';
	}
	try {
		const inner = JSON.parse(raw) as { error?: unknown; message?: unknown } | null;
		const text = inner?.error ?? inner?.message;
		if (typeof text === 'string' && text.trim() !== '') {
			return text;
		}
	} catch {
		// Plain text: shown as it is
	}
	return raw.trim().startsWith('{') ? 'Upload failed' : raw;
}
