// A signal that aborts after `ms`. AbortSignal.timeout is missing before Safari 16, Chrome 103
// and Firefox 100, where calling it throws before the request is sent; there an AbortController
// and a timer give the same limit. Call clear() when the request settles to drop that timer.
export function timeoutSignal(ms: number): { signal: AbortSignal; clear: () => void } {
	if (typeof AbortSignal.timeout === 'function') {
		return { signal: AbortSignal.timeout(ms), clear: () => undefined };
	}
	const controller = new AbortController();
	const timer = setTimeout(
		() => controller.abort(new DOMException('The request timed out.', 'TimeoutError')),
		ms
	);
	return { signal: controller.signal, clear: () => clearTimeout(timer) };
}
