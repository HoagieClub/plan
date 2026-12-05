import { create } from 'zustand';

// After a search card's "+", the card stays where it was, showing "Added", this long before the
// results leave it out. The second click of a double-click then lands on it (and is ignored)
// instead of on the card that would have moved up under the mouse.
export const ADDED_HOLD_MS = 400;

interface JustAddedStore {
	// Course guids whose card is being held in the results
	held: Record<string, true>;
	// beforeRelease runs just before the hold ends (the card can leave the list in that render),
	// so the card can hand on keyboard focus while it is still on the page
	hold: (guid: string, beforeRelease?: () => void) => void;
}

const timers = new Map<string, ReturnType<typeof setTimeout>>();

export const useJustAddedStore = create<JustAddedStore>()((set) => ({
	held: {},
	hold: (guid, beforeRelease) => {
		clearTimeout(timers.get(guid));
		set((state) => ({ held: { ...state.held, [guid]: true } }));
		timers.set(
			guid,
			setTimeout(() => {
				timers.delete(guid);
				beforeRelease?.();
				set((state) => {
					const { [guid]: _done, ...rest } = state.held;
					return { held: rest };
				});
			}, ADDED_HOLD_MS)
		);
	},
}));
