// Browser storage kept per signed-in account, so a second person signing in on the same browser
// never sees the first person's saved values. The account (netId) is set by the user store once
// the profile loads; until then nothing is read or saved. Storage errors (private mode, blocked
// storage) just mean the value is not remembered.

let account = '';

export function setStorageAccount(id: string): void {
	account = id.trim();
}

export function storageAccount(): string {
	return account;
}

/** `base` for the signed-in account ("hoagieplan.x.u.<netId>"), or null when nobody is signed in. */
export function accountKey(base: string, id: string = account): string | null {
	return id ? `${base}.u.${encodeURIComponent(id)}` : null;
}

/**
 * The signed-in account's value for `base`. The first time an account reads it, a value saved
 * before values were per account (under `legacyKey`) moves to this account and the old copy is
 * removed. Other accounts' values are never read.
 */
export function readAccountItem(base: string, legacyKey: string | null = base): string | null {
	const key = accountKey(base);
	if (!key) {
		return null;
	}
	try {
		const own = localStorage.getItem(key);
		if (own !== null || legacyKey === null) {
			return own;
		}
		const legacy = localStorage.getItem(legacyKey);
		if (legacy !== null) {
			localStorage.setItem(key, legacy);
			localStorage.removeItem(legacyKey);
		}
		return legacy;
	} catch {
		return null;
	}
}

/** Saves (or, for null, removes) the signed-in account's value for `base`. */
export function writeAccountItem(base: string, value: string | null): void {
	const key = accountKey(base);
	if (!key) {
		return;
	}
	try {
		if (value === null) {
			localStorage.removeItem(key);
		} else {
			localStorage.setItem(key, value);
		}
	} catch {
		// Not remembered; the value still works for this visit
	}
}

/** Reads and removes an unkeyed value saved before values were per account (signed in only). */
export function takeUnkeyedItem(key: string): string | null {
	if (!account) {
		return null;
	}
	try {
		const value = localStorage.getItem(key);
		if (value !== null) {
			localStorage.removeItem(key);
		}
		return value;
	} catch {
		return null;
	}
}
