// The API proxy's backend path from Next's decoded catch-all segments, each one encoded again
export function encodePathSegments(segments: readonly string[]): string {
	return segments.map(encodeURIComponent).join('/');
}
