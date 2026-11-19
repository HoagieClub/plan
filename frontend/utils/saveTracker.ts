/**
 * Keeps saves and reloads of the plan from racing each other.
 *
 * A reload answered while a save is still on its way would show the plan from before that
 * save, with nothing to correct it afterwards. So a reload asked for during a save waits,
 * and a save started during a reload asks for one more reload when the saves are done.
 */
export interface SaveTracker {
	/** Number of saves still in flight. */
	pending(): number;
	/** Call when a save starts. */
	saveStarted(): void;
	/** Call when a save finishes (ok or not). True when a reload should run now. */
	saveFinished(): boolean;
	/** Ask to reload. True when it may start now; false when it is deferred until saves finish. */
	reloadRequested(): boolean;
	/** Call when a reload that was allowed to start has finished. True when another should run now. */
	reloadFinished(): boolean;
	/**
	 * True when a save started after the running reload did. That reload's answer may be from
	 * before the save, so it should not be shown; the reload that follows shows the plan.
	 */
	reloadIsStale(): boolean;
}

export function createSaveTracker(): SaveTracker {
	let pendingSaves = 0;
	let reloading = false;
	let reloadWanted = false;
	let savedDuringReload = false;

	return {
		pending: () => pendingSaves,
		saveStarted() {
			pendingSaves += 1;
			// The reload now running may be answered before this save lands
			if (reloading) {
				reloadWanted = true;
				savedDuringReload = true;
			}
		},
		saveFinished() {
			pendingSaves = Math.max(0, pendingSaves - 1);
			if (pendingSaves === 0 && reloadWanted && !reloading) {
				reloadWanted = false;
				return true;
			}
			return false;
		},
		reloadRequested() {
			if (pendingSaves > 0 || reloading) {
				reloadWanted = true;
				return false;
			}
			reloading = true;
			savedDuringReload = false;
			return true;
		},
		reloadFinished() {
			reloading = false;
			if (pendingSaves === 0 && reloadWanted) {
				reloadWanted = false;
				return true;
			}
			return false;
		},
		reloadIsStale: () => savedDuringReload,
	};
}
