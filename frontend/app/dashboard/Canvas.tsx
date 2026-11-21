import type { CSSProperties } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
	closestCenter,
	defaultDropAnimationSideEffects,
	DndContext,
	DragOverlay,
	getFirstCollision,
	KeyboardSensor,
	MeasuringStrategy,
	MouseSensor,
	pointerWithin,
	rectIntersection,
	TouchSensor,
	useSensor,
	useSensors,
} from '@dnd-kit/core';
import { SortableContext } from '@dnd-kit/sortable';
import { createPortal } from 'react-dom';

import useAlmostCompletedMinorsModal from '@/components/AlmostCompletedMinorsModal/AlmostCompletedMinorsModal';
import containerStyles from '@/components/Container/Container.module.css';
import { DroppableContainer } from '@/components/DashboardDroppableContainer';
import { DashboardSearchResults } from '@/components/DashboardSearchResults';
import { Item } from '@/components/Item';
import { TabbedMenu } from '@/components/TabbedMenu/TabbedMenu';
import { useUploadModal } from '@/components/UploadModal/Upload';
import {
	SESSION_EXPIRED_MESSAGE,
	failureFromResponse,
	isFailedResponse,
	loginUrl,
} from '@/services/requestFailure';
import { fetchCustomUser } from '@/services/userService';
import useSearchStore from '@/store/searchSlice';
import { useSortStore } from '@/store/sortSlice';
import useUserSlice from '@/store/userSlice';
import type { Course, Profile } from '@/types';
import { announce } from '@/utils/announce';
import { courseCode, getPrimaryColor, getSecondaryColor } from '@/utils/courseColors';
import {
	dashboardId,
	failedMoveStillInPlace,
	readPlannedCourses,
	searchIdsNotPlanned,
	semesterCourseIds,
} from '@/utils/plannedCourses';
import { createSaveTracker } from '@/utils/saveTracker';
import { effectiveSortOrder, hasAnyRating, sortCourses } from '@/utils/sortCourses';

import { DASHBOARD_COLUMN_HEIGHT, SEARCH_RESULTS_ID } from './constants';
import {
	isDroppableVisible,
	coordinateGetter as multipleContainersCoordinateGetter,
} from './multipleContainersKeyboardCoordinates';
import { SortableItem } from './SortableItem';

import type {
	Announcements,
	CollisionDetection,
	DropAnimation,
	KeyboardCoordinateGetter,
	Modifiers,
	UniqueIdentifier,
} from '@dnd-kit/core';

const containerGridHeight = DASHBOARD_COLUMN_HEIGHT;

// Widths are relative to viewport width.
// Search container width is 24vw, inherited from Container.module.css
const courseWidth = '10.5vw';
const extendedCourseWidth = '22.0vw';

const staticRectSortingStrategy = () => {
	return {
		x: 0,
		y: 0,
		scaleX: 1,
		scaleY: 1,
	};
};

const transitionAnimation = 'width 0.2s ease-in-out, left 0.2s ease-in-out';

const dropAnimation: DropAnimation = {
	duration: 200,
	sideEffects: defaultDropAnimationSideEffects({
		styles: {
			active: {
				opacity: '0.9',
			},
		},
	}),
};

type Items = Record<UniqueIdentifier, UniqueIdentifier[]>;

type Props = {
	profile: Profile;
	adjustScale?: boolean;
	columns?: number;

	// TODO: Consider removing since we populate semester bins based on classyear
	initialItems?: Items;
	containerStyle?: CSSProperties;

	coordinateGetter?: KeyboardCoordinateGetter;

	itemCount?: number;
	items?: Items;
	handle?: boolean;
	onRemove?(courseId: string): void;

	modifiers?: Modifiers;
	minimal?: boolean;
	scrollable?: boolean;
	vertical?: boolean;
};

export const PLACEHOLDER_ID = 'placeholder';

// Drag starts: see the sensors below
export const CHIP_MOUSE_ACTIVATION = { distance: 5 };
export const CHIP_TOUCH_ACTIVATION = { delay: 250, tolerance: 5 };

const CHANGES_OFF_MESSAGE = 'Changes are off until your courses load.';
// A save that has not answered by then is treated as failed
const SAVE_TIMEOUT_MS = 20_000;

// Ids of every course in a semester box, optionally leaving one out
function plannedIds(all: Items, except?: string): string[] {
	return Object.keys(all)
		.filter((key) => key !== SEARCH_RESULTS_ID)
		.flatMap((key) => all[key].map(String))
		.filter((id) => id !== except);
}
const defaultClassYear = new Date().getFullYear() + 1;

export function Canvas({
	profile,
	adjustScale = false,
	columns = 2,
	handle = true,
	containerStyle,
	coordinateGetter = multipleContainersCoordinateGetter,
	minimal = false,
	scrollable,
}: Props) {
	// Subscribe to user slice to let Canvas and Nav/UserSettings sync academicPlan states
	// This allows us to re-render TabbedMenu when academicPlan changes without reloading the entire page
	const { updateRequirements } = useUserSlice((state) => ({
		updateRequirements: state.updateRequirements,
	}));

	// Used after a transcript import; loadCourses is defined further down
	const refreshData = () => loadCourses();

	const { openUploadModal, uploadModal, notification } = useUploadModal(profile, refreshData);
	const { openAlmostCompletedMinorsModal, almostCompletedModal } = useAlmostCompletedMinorsModal();

	// Course cards fill their grid column (two per row in a semester) and may shrink below
	// the card's default minimum, so the right-hand card is never clipped by a narrow box
	const wrapperStyle = useCallback(
		() => ({
			width: '100%',
			minWidth: 0,
		}),
		[]
	);
	const searchWrapperStyle = useCallback(
		() => ({
			width: '100%',
			overflow: 'hidden', // Ensure overflow is hidden
			whiteSpace: 'nowrap', // Keep the text on a single line
			textOverflow: 'ellipsis', // Add ellipsis to text overflow
		}),
		[]
	);

	// The width of the semester bins
	const semesterStyle = {
		...containerStyle,
		// Fill the grid cell rather than a fixed vw width, so narrow windows do not overflow
		width: 'auto',
		minWidth: 0,
	};

	const classYear = profile.classYear ?? defaultClassYear;

	const generateSemesters = (classYear: number): Items => {
		const semesters: Items = {};
		const startYear = classYear - 4;

		for (let year = startYear; year < classYear; ++year) {
			semesters[`Fall ${year}`] = [];
			semesters[`Spring ${year + 1}`] = [];
		}
		return semesters;
	};

	// The semester boxes of this class year only: boxes named for an earlier class year are
	// dropped, since a course dropped into one would be saved outside the plan's eight semesters
	const updateSemesters = (
		prevItems: Items,
		classYear: number,
		userCourses: Record<string, Course[]>
	): Items => {
		const next: Items = { [SEARCH_RESULTS_ID]: prevItems[SEARCH_RESULTS_ID] ?? [] };
		const startYear = classYear - 4;
		let semester = 1;
		for (let year = startYear; year < classYear; ++year) {
			// Unique course ids; a semester missing from the data is treated as empty
			next[`Fall ${year}`] = semesterCourseIds(userCourses, semester);
			semester += 1;

			next[`Spring ${year + 1}`] = semesterCourseIds(userCourses, semester);
			semester += 1;
		}
		return next;
	};

	const semesters = generateSemesters(classYear);
	const [items, setItems] = useState<Items>(() => ({
		[SEARCH_RESULTS_ID]: [], // Initialize search container with no courses
		...semesters,
	}));

	type Dictionary = {
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		[key: string]: any; // TODO: Aim to replace 'any' with more specific types.
	};

	// Initialize a more structured dictionary if possible
	const initialRequirements: Dictionary = {};

	// State for academic requirements
	const [academicPlan] = useState<Dictionary>(initialRequirements);

	// TODO: Make this dynamic later
	const userMajorCode = 'COS-BSE';
	const userMinors = [];
	const userCertificates = [];

	// Structure to hold degree requirements
	const degreeRequirements: Dictionary = { General: '' };

	// Add major to degree requirements if it's a string
	if (userMajorCode && typeof userMajorCode === 'string') {
		degreeRequirements[userMajorCode] = academicPlan[userMajorCode] ?? {};
	}

	// Iterate over minors and add them to degree requirements if their code is a string
	userMinors.forEach((minor) => {
		const minorCode = minor.code;
		if (minorCode && typeof minorCode === 'string') {
			degreeRequirements[minorCode] = academicPlan[minorCode] ?? {};
		}
	});

	// Iterate over certificates and add them to degree requirements if their code is a string
	userCertificates.forEach((certificate) => {
		const certificateCode = certificate.code;
		if (certificateCode && typeof certificateCode === 'string') {
			degreeRequirements[certificateCode] = academicPlan[certificateCode] ?? {};
		}
	});

	// Set when the user's courses could not be loaded (failed request, expired session).
	// While set, adding courses is off: the boxes are empty and a save would likely fail too.
	const [coursesLoadError, setCoursesLoadError] = useState(false);
	// Set when moving or removing a course could not be saved
	const [saveError, setSaveError] = useState(false);
	// A load or save was answered with "not logged in" (401 or a login redirect): Log in
	const [sessionExpired, setSessionExpired] = useState(false);
	// A blocked action (drop, remove, import) briefly outlines the error message and puts the
	// reason in a polite live region, so screen-reader users hear why nothing happened
	const [alertNudge, setAlertNudge] = useState(false);
	const [liveText, setLiveText] = useState('');
	const nudgeTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
	const liveTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
	const nudgeAlert = () => {
		setAlertNudge(true);
		if (nudgeTimeout.current) {
			clearTimeout(nudgeTimeout.current);
		}
		nudgeTimeout.current = setTimeout(() => setAlertNudge(false), 1200);
		// Empty the line, then fill it a moment later, so a repeat is announced again
		setLiveText('');
		if (liveTimeout.current) {
			clearTimeout(liveTimeout.current);
		}
		liveTimeout.current = setTimeout(() => setLiveText(CHANGES_OFF_MESSAGE), 50);
	};
	useEffect(
		() => () => {
			if (nudgeTimeout.current) {
				clearTimeout(nudgeTimeout.current);
			}
			if (liveTimeout.current) {
				clearTimeout(liveTimeout.current);
			}
		},
		[]
	);
	const [retrying, setRetrying] = useState(false);
	const retryLabel = coursesLoadError ? 'Retry' : 'Reload';
	let alertText = "Couldn't save that change, so it was undone. Please try again.";
	if (sessionExpired) {
		alertText = SESSION_EXPIRED_MESSAGE;
	} else if (coursesLoadError) {
		alertText = `Couldn't load your courses. ${CHANGES_OFF_MESSAGE}`;
	}

	// Orders saves and reloads so a reload never shows the plan from before a save in flight
	const saveTracker = useRef(createSaveTracker()).current;
	const [pendingSaves, setPendingSaves] = useState(0);
	const reloadBusy = retrying || pendingSaves > 0;

	// The latest search results, for putting back a course whose save failed
	const searchResultsRef = useRef<Course[]>([]);
	// The latest boxes, so a failed save says "moved back" only when it moves the course back
	const itemsRef = useRef(items);
	useEffect(() => {
		itemsRef.current = items;
	}, [items]);
	// A failed save puts the course back where it was (`from`), unless it was moved again since
	const revertMove = useCallback((id: string, from: UniqueIdentifier, to: UniqueIdentifier) => {
		setItems((current) => {
			const toSemester = to !== SEARCH_RESULTS_ID;
			// Moved again since (or already back): leave it
			if (!failedMoveStillInPlace(current, id, String(from), String(to), SEARCH_RESULTS_ID)) {
				return current;
			}
			const next = { ...current };
			if (toSemester) {
				next[to] = next[to].filter((item) => item !== id);
			}
			if (from !== SEARCH_RESULTS_ID) {
				next[from] = [...next[from], id];
			}
			next[SEARCH_RESULTS_ID] = searchIdsNotPlanned(plannedIds(next), searchResultsRef.current);
			return next;
		});
	}, []);

	// Saves a course's semester; when the request fails or is rejected the move is undone and
	// the error flagged (with Log in for an expired session)
	const saveCourseSemester = useCallback(
		(id: UniqueIdentifier, semesterId: UniqueIdentifier, from: UniqueIdentifier) => {
			const [courseId, crosslistings] = id.toString().split('|');
			const failed = (expired = false) => {
				setSaveError(true);
				setSessionExpired((was) => was || expired);
				const goesBack = failedMoveStillInPlace(
					itemsRef.current,
					id.toString(),
					String(from),
					String(semesterId),
					SEARCH_RESULTS_ID
				);
				revertMove(id.toString(), from, semesterId);
				// The drag's own announcement said it was dropped; say that it went back, or, when it
				// was moved again since (and stays there), only that this save failed
				const course = crosslistings ?? courseId;
				const place = from === SEARCH_RESULTS_ID ? 'search results' : String(from);
				announce(
					goesBack
						? `Couldn't save, so ${course} was moved back to ${place}.`
						: `Couldn't save an earlier move of ${course}.`
				);
			};
			saveTracker.saveStarted();
			setPendingSaves(saveTracker.pending());
			// With a time limit: a save that never answers would hold back every reload
			void fetch('/api/hoagie/update_courses', {
				method: 'POST',
				// The class year the box names come from: the server refuses the save if it changed
				body: JSON.stringify({ courseId, crosslistings, semesterId, classYear }),
				signal: AbortSignal.timeout(SAVE_TIMEOUT_MS),
			})
				.then((response) => {
					// Also a login redirect (it answers 200 with the login page)
					if (isFailedResponse(response)) {
						failed(failureFromResponse(response).sessionExpired);
					}
					// The class year changed elsewhere (another tab): take the saved one, which renames
					// the boxes and reloads the plan, so the next move saves
					if (response.status === 409) {
						void fetchCustomUser().then((user) => {
							if (user?.classYear) {
								useUserSlice.getState().updateProfile({ classYear: user.classYear });
							}
						});
					}
					void updateRequirements();
				})
				.catch(() => failed())
				.finally(() => {
					const reloadNow = saveTracker.saveFinished();
					setPendingSaves(saveTracker.pending());
					// A reload was asked for, or was running, while this save was in flight
					if (reloadNow) {
						void loadCoursesRef.current();
					}
				});
		},
		[classYear, revertMove, saveTracker, updateRequirements]
	);

	// Returns null, and flags the error, when the request fails or returns an error body
	const fetchCourses = useCallback(async () => {
		try {
			const response = await fetch(`/api/hoagie/fetch_courses`);
			const data = await readPlannedCourses<Course>(response);
			setCoursesLoadError(data === null);
			if (data === null && isFailedResponse(response)) {
				setSessionExpired((expired) => expired || failureFromResponse(response).sessionExpired);
			}
			if (data !== null) {
				setSessionExpired(false);
				// Loaded: drop the "changes are off" line so a later load error does not repeat it
				if (liveTimeout.current) {
					clearTimeout(liveTimeout.current);
				}
				setLiveText('');
			}
			return data;
		} catch {
			setCoursesLoadError(true);
			return null;
		}
	}, []);

	const rawSearchResults = useSearchStore((state) => state.searchResults);
	const sortOrder = useSortStore((state) => state.sortOrder);
	// Client-side sort, the only one on the dashboard: results are unpaginated (dashboard searches
	// always have text, so the server's 500 cap does not apply), and a requirement's course list
	// does not come from a search at all. Both the
	// virtualized rows (indexed by position) and the draggable item IDs derive from it.
	const staticSearchResults = useMemo(
		() =>
			sortCourses(rawSearchResults, effectiveSortOrder(sortOrder, hasAnyRating(rawSearchResults))),
		[rawSearchResults, sortOrder]
	);
	const [searchResults, setSearchResults] = useState(staticSearchResults);
	searchResultsRef.current = searchResults;

	// Loads the user's courses into the semester boxes and rechecks requirements. Also the
	// "Retry" action of the error message, and the refresh after a transcript import.
	const loadCourses = useCallback(async () => {
		// Deferred while saves are in flight; it runs when the last one finishes
		if (!saveTracker.reloadRequested()) {
			return;
		}
		try {
			const fetchedData = await fetchCourses();
			// Skipped when a save started during this reload: the answer may be from before that
			// save, and the reload that follows shows the plan
			if (fetchedData && !saveTracker.reloadIsStale()) {
				setSaveError(false);
				setItems((prevItems) => {
					const next = updateSemesters(prevItems, classYear, fetchedData);
					// A course whose save failed goes back to the search list
					next[SEARCH_RESULTS_ID] = searchIdsNotPlanned(plannedIds(next), searchResults);
					return next;
				});
			}
			await updateRequirements();
		} catch (err) {
			console.error('Error fetching courses:', err);
		} finally {
			// A save started during this reload: load once more so its result is shown
			if (saveTracker.reloadFinished()) {
				void loadCoursesRef.current();
			}
		}
	}, [classYear, fetchCourses, saveTracker, searchResults, updateRequirements]);

	// Fetch user courses and check requirements on initial render. Search results changing
	// must not refetch, so the latest loader is read through a ref.
	const loadCoursesRef = useRef(loadCourses);
	loadCoursesRef.current = loadCourses;
	useEffect(() => {
		// A new class year renames every box, so no course can be dropped into an old name. Courses
		// are stored as semesters 1-8 counted from the class year, so each box keeps its courses
		// under its new name (the first box is still freshman fall) until the reload answers.
		setItems((prevItems) => {
			const names = Object.keys(prevItems).filter((key) => key !== SEARCH_RESULTS_ID);
			const wanted = Object.keys(generateSemesters(classYear));
			if (names.length === wanted.length && wanted.every((name) => name in prevItems)) {
				return prevItems;
			}
			const next: Items = { [SEARCH_RESULTS_ID]: prevItems[SEARCH_RESULTS_ID] ?? [] };
			wanted.forEach((name, index) => {
				next[name] = names.length === wanted.length ? (prevItems[names[index]] ?? []) : [];
			});
			return next;
		});
		void loadCoursesRef.current();
	}, [classYear]);

	useEffect(() => {
		setSearchResults(staticSearchResults);
	}, [staticSearchResults]);

	// Memoize the enabled course IDs set for fast lookup
	const enabledCourseIds = useMemo(() => {
		return new Set(items[SEARCH_RESULTS_ID]);
	}, [items]);

	useEffect(() => {
		setItems((prevItems) => ({
			...prevItems,
			[SEARCH_RESULTS_ID]: searchIdsNotPlanned(plannedIds(prevItems), searchResults),
		}));
	}, [searchResults]);

	const initialContainers = [SEARCH_RESULTS_ID, ...Object.keys(semesters)];
	const containers = initialContainers;
	const [activeId, setActiveId] = useState<UniqueIdentifier | null>(null);
	const [activeContainerId, setActiveContainerId] = useState<UniqueIdentifier | null>(null);
	const lastOverId = useRef<UniqueIdentifier | null>(null);
	const recentlyMovedToNewContainer = useRef(false);
	const pointerOutside = useRef(false);
	// isSortingContainer is legacy code, since we are not using sortable containers
	const isSortingContainer = false;
	const [overContainerId, setOverContainerId] = useState<UniqueIdentifier | null>(null);

	/**
	 * Custom collision detection strategy optimized for multiple containers
	 *
	 * - First, find any droppable containers intersecting with the pointer.
	 * - If there are none, find intersecting containers with the active draggable.
	 * - If there are no intersecting containers, return the last matched intersection
	 *
	 */
	const collisionDetectionStrategy: CollisionDetection = useCallback(
		(allArgs) => {
			// Chips scrolled out of view in a "+N more" box lie over the box below: they never
			// catch a drop meant for that box (the dragged chip itself always counts)
			const args = {
				...allArgs,
				droppableContainers: allArgs.droppableContainers.filter(
					(entry) =>
						entry.id === allArgs.active.id || entry.id in items || isDroppableVisible(entry)
				),
			};
			// Start by finding any intersecting droppable
			const pointerIntersections = pointerWithin(args);
			// A pointer over no semester (and not the search list): letting go there cancels the
			// move. Keyboard drags have no pointer and keep using the nearest box.
			pointerOutside.current =
				Boolean(args.pointerCoordinates) && pointerIntersections.length === 0;
			const intersections =
				pointerIntersections.length > 0
					? // If there are droppables intersecting with the pointer, return those
						pointerIntersections
					: rectIntersection(args);
			let overId = getFirstCollision(intersections, 'id');

			if (overId !== null) {
				if (overId in items) {
					const containerItems = items[overId];

					// If a container is matched and it contains items (columns 'A', 'B', 'C')
					if (containerItems.length > 0) {
						// Return the closest droppable within that container
						overId = closestCenter({
							...args,
							droppableContainers: args.droppableContainers.filter(
								(container) => container.id !== overId && containerItems.includes(container.id)
							),
						})[0]?.id;
					}
				}

				lastOverId.current = overId;

				return [{ id: overId }];
			}
			// When a draggable item moves to a new container, the layout may shift
			// and the `overId` may become `null`. We manually set the cached `lastOverId`
			// to the id of the draggable item that was moved to the new container, otherwise
			// the previous `overId` will be returned which can cause items to incorrectly shift positions
			if (recentlyMovedToNewContainer.current) {
				lastOverId.current = activeId;
			}

			// If no droppable is matched, return the last match
			return lastOverId.current ? [{ id: lastOverId.current }] : [];
		},
		[activeId, items]
	);
	const [clonedItems, setClonedItems] = useState<Items | null>(null);
	// The whole chip drags (no handle): a press that moves 5px drags, a shorter one is a click
	// that opens the details; on touch a 250ms hold drags and a quick swipe still scrolls
	const sensors = useSensors(
		useSensor(MouseSensor, { activationConstraint: CHIP_MOUSE_ACTIVATION }),
		useSensor(TouchSensor, { activationConstraint: CHIP_TOUCH_ACTIVATION }),
		useSensor(KeyboardSensor, {
			coordinateGetter,
		})
	);
	const findContainer = (id?: UniqueIdentifier) => {
		if (id === null || id === undefined) {
			return;
		}
		if (id in items) {
			return id;
		}
		return Object.keys(items).find((key) => items[key].includes(id));
	};

	// What screen readers hear while dragging: course codes and semester names, not internal ids
	const courseName = (id?: UniqueIdentifier) => {
		const text = String(id ?? '').replace('|disabled', '');
		return text.includes('|') ? text.split('|')[1] : text;
	};
	const placeName = (id?: UniqueIdentifier) => {
		const container = findContainer(id);
		return container === SEARCH_RESULTS_ID ? 'search results' : String(container ?? '');
	};
	const announcements: Announcements = {
		onDragStart: ({ active }) => `Picked up ${courseName(active.id)} from ${placeName(active.id)}.`,
		onDragOver: ({ active, over }) =>
			over
				? `${courseName(active.id)} is over ${placeName(over.id)}.`
				: `${courseName(active.id)} is not over a semester.`,
		onDragEnd: ({ active, over }) =>
			over
				? `${courseName(active.id)} was dropped in ${placeName(over.id)}.`
				: `${courseName(active.id)} was dropped back where it was.`,
		onDragCancel: ({ active }) => `Moving ${courseName(active.id)} was cancelled.`,
	};

	const onDragCancel = () => {
		if (clonedItems) {
			// Reset items to their original state in case items have been
			// Dragged across containers
			setItems(clonedItems);
		}

		setActiveId(null);
		setActiveContainerId(null);
		setOverContainerId(null);
		setClonedItems(null);
	};

	return (
		<div
			style={{
				display: 'flex',
				flexDirection: 'row',
				placeItems: 'center',
				// The full width, so the columns can wrap on narrow windows (Container.module.css)
				width: '100%',
				minWidth: 0,
			}}
		>
			{(coursesLoadError || saveError) && (
				<div
					role='alert'
					className={`fixed bottom-4 left-1/2 z-50 flex max-w-[90vw] -translate-x-1/2 items-center gap-3 rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800 shadow ${alertNudge ? 'ring-2 ring-red-500' : ''}`}
				>
					<span>{alertText}</span>
					{sessionExpired ? (
						<a
							href={loginUrl('/dashboard')}
							className='shrink-0 rounded bg-red-800 px-2 py-0.5 font-medium text-white hover:bg-red-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-600'
						>
							Log in
						</a>
					) : null}
					<button
						hidden={sessionExpired}
						type='button'
						// Not while a save is in flight: the reload could show the plan from before it.
						// aria-disabled, not disabled, so keyboard focus stays on the button.
						aria-disabled={reloadBusy}
						onClick={() => {
							if (reloadBusy) {
								return;
							}
							setRetrying(true);
							void loadCourses().finally(() => setRetrying(false));
						}}
						className='shrink-0 rounded border border-red-300 bg-white px-2 py-0.5 font-medium text-red-800 hover:bg-red-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-600 aria-disabled:cursor-not-allowed aria-disabled:opacity-60 aria-disabled:hover:bg-white'
					>
						{pendingSaves > 0 && !retrying ? 'Saving…' : null}
						{retrying ? 'Loading…' : null}
						{pendingSaves === 0 && !retrying ? retryLabel : null}
					</button>
				</div>
			)}
			{/* Says why a drop, removal or import was refused */}
			<div aria-live='polite' className='sr-only'>
				{coursesLoadError ? liveText : ''}
			</div>
			<DndContext
				accessibility={{ announcements }}
				sensors={sensors}
				collisionDetection={collisionDetectionStrategy}
				measuring={{
					droppable: {
						strategy: MeasuringStrategy.Always,
					},
				}}
				onDragStart={({ active }) => {
					const activeContainer = findContainer(active.id);

					pointerOutside.current = false;
					setActiveId(active.id);
					setActiveContainerId(activeContainer ?? null);
					setOverContainerId(activeContainer ?? null);
					setClonedItems(items);
				}}
				onDragOver={({ active, over }) => {
					const overId = over?.id;
					if (overId === null || overId === undefined || active.id in items) {
						return;
					}
					// Courses did not load: nothing may be dropped into a semester
					if (coursesLoadError) {
						return;
					}

					const overContainer = findContainer(overId);
					const activeContainer = findContainer(active.id);
					setOverContainerId(overContainer ?? null);

					if (!overContainer || !activeContainer) {
						return;
					}

					if (activeContainer !== overContainer) {
						setItems((items) => {
							const activeItems = items[activeContainer];
							const activeIndex = activeItems.indexOf(active.id);
							recentlyMovedToNewContainer.current = true;

							return {
								...items,
								[activeContainer]: items[activeContainer].filter((item) => item !== active.id),
								[overContainer]: [...items[overContainer], items[activeContainer][activeIndex]],
							};
						});
					}
				}}
				onDragEnd={async ({ active, over }) => {
					// Active and over are course draggables.
					if (!activeContainerId) {
						setActiveId(null);
						return;
					}

					const overId = over?.id;

					if (overId === null || overId === undefined) {
						setActiveId(null);
						setActiveContainerId(null);
						return;
					}

					const overContainerId = findContainer(overId);

					if (overContainerId && activeContainerId !== overContainerId && !coursesLoadError) {
						saveCourseSemester(active.id, overContainerId, activeContainerId);
					}

					setActiveId(null);
					setActiveContainerId(null);
					setOverContainerId(null);
				}}
				cancelDrop={() => {
					if (coursesLoadError) {
						nudgeAlert();
						return true;
					}
					if (pointerOutside.current) {
						return true;
					}
					return overContainerId === SEARCH_RESULTS_ID;
				}}
				onDragCancel={onDragCancel}
			>
				<SortableContext items={[...containers, PLACEHOLDER_ID]}>
					<div className={containerStyles.dashboardRow}>
						{/* Left Section for Search Results */}
						{containers.includes(SEARCH_RESULTS_ID) && (
							<DashboardSearchResults
								searchResultsId={SEARCH_RESULTS_ID}
								items={items[SEARCH_RESULTS_ID]}
								staticSearchResults={staticSearchResults}
								enabledCourseIds={enabledCourseIds}
								handle={handle}
								wrapperStyle={wrapperStyle}
								searchWrapperStyle={searchWrapperStyle}
								containerStyle={containerStyle}
								scrollable={scrollable}
								openUploadModal={() => (coursesLoadError ? nudgeAlert() : openUploadModal())}
								openAlmostCompletedMinorsModal={openAlmostCompletedMinorsModal}
								uploadModal={uploadModal}
								notification={notification}
								almostCompletedModal={almostCompletedModal}
							/>
						)}

						{/* Center Section for other containers in a 2x4 grid */}
						<div className={containerStyles.gridContainer}>
							{containers
								.filter((id) => id !== 'Search Results')
								.map((containerId) => (
									<div
										key={containerId}
										style={{
											display: 'flex',
											flexDirection: 'column',
											height: `calc(${containerGridHeight} / 4)`,
										}}
									>
										<DroppableContainer
											key={containerId}
											id={containerId}
											label={minimal ? undefined : `${containerId}`}
											columns={columns}
											items={items[containerId] || []}
											scrollable={scrollable}
											style={semesterStyle}
											unstyled={minimal}
											height={`calc(${containerGridHeight} / 4)`}
										>
											<SortableContext
												items={items[containerId] || []}
												strategy={staticRectSortingStrategy}
											>
												{items[containerId] &&
													items[containerId].map((course, index) => (
														<SortableItem
															disabled={isSortingContainer}
															key={index}
															id={course}
															index={index}
															handle={handle}
															wrapperStyle={wrapperStyle}
															onRemove={() => handleRemove(course, containerId)}
															containerId={containerId}
														/>
													))}
											</SortableContext>
										</DroppableContainer>
									</div>
								))}
						</div>

						{/* Right section for requirements */}
						<div
							className={containerStyles.requirementsColumn}
							style={{ height: containerGridHeight }}
						>
							<TabbedMenu />
						</div>
					</div>
				</SortableContext>

				{createPortal(
					<DragOverlay adjustScale={adjustScale} dropAnimation={dropAnimation}>
						{activeId ? renderSortableItemDragOverlay(activeId) : null}
					</DragOverlay>,
					document.body
				)}
			</DndContext>
		</div>
	);

	function renderSortableItemDragOverlay(id: UniqueIdentifier) {
		const fromSearch = activeContainerId === SEARCH_RESULTS_ID;
		// From a semester: fill the overlay box, which dnd-kit sizes to the picked-up card, so the
		// overlay is exactly the card's size (minWidth 0 beats the card's 125px default minimum).
		// From search: the wide search-card width over the list, the course width elsewhere.
		const dynamicWrapperStyle = fromSearch
			? {
					width: overContainerId === SEARCH_RESULTS_ID ? extendedCourseWidth : courseWidth,
					left:
						overContainerId !== SEARCH_RESULTS_ID
							? `calc(${extendedCourseWidth} - ${courseWidth})`
							: '0vw',
					transition: transitionAnimation, // Ensure smooth transition
				}
			: { width: '100%', minWidth: 0 };

		// Same color as the chip being dragged: a search result passes its own course code
		// (the first cross-listing can be another department's)
		const cleanId = String(id).replace('|disabled', '');
		const course = rawSearchResults.find((result) => dashboardId(result) === cleanId);
		const code = course ? courseCode(course) : undefined;

		return (
			<Item
				value={id}
				handle={handle}
				color_primary={getPrimaryColor(cleanId, code)}
				color_secondary={getSecondaryColor(cleanId, code)}
				wrapperStyle={dynamicWrapperStyle}
				dragOverlay
			/>
		);
	}

	function handleRemove(value: UniqueIdentifier, containerId: UniqueIdentifier) {
		// Courses did not load: no changes, removal included
		if (coursesLoadError) {
			nudgeAlert();
			return;
		}
		// The chip goes away under the focus: on to the next chip's Remove, else the search box
		const focused = document.activeElement;
		const list = focused?.closest('ul');
		const removeButtons = (root: Element) => [
			...root.querySelectorAll<HTMLElement>('button[aria-label^="Remove "]'),
		];
		const index =
			list && focused instanceof HTMLElement ? removeButtons(list).indexOf(focused) : -1;
		if (index >= 0) {
			requestAnimationFrame(() => {
				const left = list?.isConnected ? removeButtons(list) : [];
				(
					left[Math.min(index, left.length - 1)] ??
					document.querySelector<HTMLElement>('input[placeholder="Search courses"]')
				)?.focus();
			});
		}
		setItems((items) => ({
			...items,
			[SEARCH_RESULTS_ID]: searchIdsNotPlanned(plannedIds(items, value.toString()), searchResults),
			[containerId]: items[containerId].filter((course) => course !== value.toString()),
		}));

		saveCourseSemester(value, SEARCH_RESULTS_ID, containerId);
	}
}
