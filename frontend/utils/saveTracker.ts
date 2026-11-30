/**
 * Keeps saves and reloads of the plan from racing each other.
 *
 * A reload answered while a save is still on its way would show the plan from before that
 * save, with nothing to correct it afterwards. So a reload asked for during a save waits,
 * and a save started during a reload asks for one more reload when the saves are done.
 */
export function createSaveTracker() {
	let pendingSaves = 0;
	let reloading = false;
	let reloadWanted = false;
	let savedDuringReload = false;

	return {
		/** Number of saves still in flight. */
		pending: () => pendingSaves,
		saveStarted() {
			pendingSaves += 1;
			// The reload now running may be answered before this save lands
			if (reloading) {
				reloadWanted = true;
				savedDuringReload = true;
			}
		},
		/** A save finished (ok or not). True when a reload should run now. */
		saveFinished() {
			pendingSaves = Math.max(0, pendingSaves - 1);
			if (pendingSaves === 0 && reloadWanted && !reloading) {
				reloadWanted = false;
				return true;
			}
			return false;
		},
		/** Ask to reload. True when it may start now; false when it waits until saves finish. */
		reloadRequested() {
			if (pendingSaves > 0 || reloading) {
				reloadWanted = true;
				return false;
			}
			reloading = true;
			savedDuringReload = false;
			return true;
		},
		/** A reload that was allowed to start has finished. True when another should run now. */
		reloadFinished() {
			reloading = false;
			if (pendingSaves === 0 && reloadWanted) {
				reloadWanted = false;
				return true;
			}
			return false;
		},
		/**
		 * True when a save started after the running reload did. That reload's answer may be from
		 * before the save, so it is not shown; the reload that follows shows the plan.
		 */
		reloadIsStale: () => savedDuringReload,
	};
}
