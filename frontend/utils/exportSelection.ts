import {
	categoryChoiceState,
	categoryKey,
	isCancelledSection,
	isCommittedEvent,
	type CategoryChoiceState,
	type ChoiceEvent,
} from './calendarConflicts';

/** The parts of a calendar event that decide whether it is exported. */
export type ExportableEvent = ChoiceEvent & { course: { crosslistings?: string | null } };

/** A course left out of an export because the user has not picked all of its sections. */
export interface SkippedCourse {
	guid: string;
	/** Short course name, e.g. "COS 324" */
	label: string;
	/** Section types still to be picked, lowercased, e.g. ["precept"] */
	pending: string[];
}

export interface ExportSelection<T> {
	/** Confirmed sections to export: one entry per section, never an unpicked option */
	sections: T[];
	/** Number of distinct courses in `sections` */
	exportedCourseCount: number;
	skipped: SkippedCourse[];
	/** Courses with no meeting time at all (e.g. "COS 999"): nothing of them is in the file */
	noMeetingTimes: string[];
}

// Any meeting with days counts: the first one can be a placeholder with no days
function hasMeetingTime(event: ExportableEvent): boolean {
	return !!event.section.class_meetings?.some((m) => !!m.days?.trim());
}

// A scheduled option in a category that still has several options and none picked
function isPendingChoice(event: ExportableEvent, state: CategoryChoiceState): boolean {
	return event.isActive && state.unresolved.has(categoryKey(event)) && hasMeetingTime(event);
}

function courseLabel(event: ExportableEvent): string {
	const first = (event.course.crosslistings ?? '').split('/')[0].trim();
	return first || event.course.guid;
}

/**
 * Picks what a calendar export may contain: only confirmed sections that meet (a meeting
 * time, not cancelled).
 * A course that still has a section type to pick (say, no precept chosen yet) is left out
 * as a whole and reported in `skipped`, so a half-chosen course is never exported.
 */
export function selectConfirmedSections<T extends ExportableEvent>(
	events: readonly T[]
): ExportSelection<T> {
	const state = categoryChoiceState(events);
	const skippedByGuid = new Map<string, SkippedCourse>();
	for (const event of events) {
		if (!isPendingChoice(event, state)) {
			continue;
		}
		const guid = event.course.guid;
		const skippedCourse = skippedByGuid.get(guid) ?? {
			guid,
			label: courseLabel(event),
			pending: [],
		};
		const type = (event.section.class_type ?? '').trim().toLowerCase() || 'section';
		if (!skippedCourse.pending.includes(type)) {
			skippedCourse.pending.push(type);
		}
		skippedByGuid.set(guid, skippedCourse);
	}

	const seenSectionIds = new Set<number>();
	const exportedGuids = new Set<string>();
	const sections = events.filter((event) => {
		// Same confirmed rule as the grid striping and conflict checks (calendarConflicts.ts)
		if (
			skippedByGuid.has(event.course.guid) ||
			!isCommittedEvent(event, state.singleOption) ||
			!hasMeetingTime(event) ||
			// A cancelled section will not meet (decision Q4-A)
			isCancelledSection(event.section)
		) {
			return false;
		}
		// A section with several meetings appears once per meeting; send it once
		if (seenSectionIds.has(event.section.id)) {
			return false;
		}
		seenSectionIds.add(event.section.id);
		exportedGuids.add(event.course.guid);
		return true;
	});

	// A course none of whose sections meets at a time (TBA, independent work)
	const timedGuids = new Set(events.filter(hasMeetingTime).map((event) => event.course.guid));
	const noMeetingTimes: string[] = [];
	for (const event of events) {
		const label = courseLabel(event);
		if (!timedGuids.has(event.course.guid) && !noMeetingTimes.includes(label)) {
			noMeetingTimes.push(label);
		}
	}

	return {
		sections,
		exportedCourseCount: exportedGuids.size,
		skipped: [...skippedByGuid.values()],
		noMeetingTimes,
	};
}

function joinWithAnd(items: readonly string[]): string {
	if (items.length <= 1) {
		return items.join('');
	}
	return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

function withArticle(noun: string): string {
	return `${/^[aeiou]/.test(noun) ? 'an' : 'a'} ${noun}`;
}

/** E.g. "COS 324 (pick a precept first) and COS 226 (pick a lab and a precept first)". */
export function describeSkippedCourses(skipped: readonly SkippedCourse[]): string {
	return joinWithAnd(
		skipped.map(
			(course) => `${course.label} (pick ${joinWithAnd(course.pending.map(withArticle))} first)`
		)
	);
}

/** E.g. "Exported 3 courses. Skipped COS 324 (pick a precept first)." */
export function describeExport(selection: ExportSelection<unknown>): string {
	const count = selection.exportedCourseCount;
	const exported = `Exported ${count} ${count === 1 ? 'course' : 'courses'}.`;
	const skipped =
		selection.skipped.length > 0 ? ` Skipped ${describeSkippedCourses(selection.skipped)}.` : '';
	return `${exported}${skipped}${describeNoMeetingTimes(selection.noMeetingTimes)}`;
}

/** E.g. " COS 999 has no meeting times and isn't in the file." ('' for none) */
export function describeNoMeetingTimes(labels: readonly string[]): string {
	if (labels.length === 0) {
		return '';
	}
	return labels.length === 1
		? ` ${labels[0]} has no meeting times and isn't in the file.`
		: ` ${joinWithAnd(labels)} have no meeting times and aren't in the file.`;
}
