// Browser storage can be blocked (private mode, blocked site data): then a value just isn't
// remembered, and `fallback` is used
export function withStorage<T>(access: (store: Storage) => T, fallback: T): T {
	try {
		return access(window.localStorage);
	} catch {
		return fallback;
	}
}
