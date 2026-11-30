"""Calendar-side schedule helpers for search's schedule filter (course_fits_time_constraint).

Rules: a course needs, for every class_type, one section that fits; TBA meetings (no days,
no times, or start == end) never fail a window or clash; a time/day search also needs one
fitting section with a real meeting. Committed calendar sections match the frontend's
isCommittedEvent (the export rule).
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import time

# Registrar statuses of a section that will not meet ("X" is the registrar's cancelled code)
CANCELLED_STATUS = re.compile(r"^(x|cancel)", re.IGNORECASE)

# Canonical weekday tokens, as stored in ClassMeeting.days ("M,W", "T,Th").
WEEKDAYS: tuple[str, ...] = ("M", "T", "W", "Th", "F", "Sa", "Su")
_DAY_ALIASES = {token.lower(): token for token in WEEKDAYS} | {
	"r": "Th",
	"tr": "Th",
	"thu": "Th",
	"thur": "Th",
	"thurs": "Th",
	"mon": "M",
	"tue": "T",
	"tues": "T",
	"wed": "W",
	"fri": "F",
	"sat": "Sa",
	"sun": "Su",
}

# CalendarEvent.start_column_index -> weekday token (1 = Monday ... 5 = Friday).
COLUMN_TO_DAY = {1: "M", 2: "T", 3: "W", 4: "Th", 5: "F"}


def parse_day_token(raw: str) -> str | None:
	"""Map one day token ("th", "Thu", "R") to its canonical form, or None if unknown."""
	return _DAY_ALIASES.get(raw.strip().lower())


def parse_days(value: str | None) -> frozenset[str]:
	"""Parse a comma separated day list ("M,W", "t,th") into canonical tokens; unknown tokens are ignored."""
	if not value:
		return frozenset()
	return frozenset(t for t in (parse_day_token(raw) for raw in value.split(",")) if t)


@dataclass(frozen=True)
class Slot:
	"""One weekly meeting on a single day, from ``start`` to ``end``."""

	day: str
	start: time
	end: time

	def overlaps(self, other: Slot) -> bool:
		# Back-to-back meetings (one ends at 10:50, next starts at 10:50) do not overlap.
		return self.day == other.day and self.start < other.end and other.start < self.end


@dataclass(frozen=True)
class BusySlot(Slot):
	"""A slot the student is already committed to, with a label for conflict reports."""

	course_pk: int | None = None
	label: str = ""


def meeting_slots(meeting) -> list[Slot]:
	"""The weekly slots of a ClassMeeting; empty when it is TBA (no days, no times, or start == end)."""
	days = parse_days(meeting.days)
	if not days or meeting.start_time is None or meeting.end_time is None or meeting.start_time == meeting.end_time:
		return []
	return [Slot(day=d, start=meeting.start_time, end=meeting.end_time) for d in days]


def overlaps_busy(slot: Slot, busy) -> bool:
	"""Whether ``slot`` overlaps any of the ``busy`` slots."""
	return any(slot.overlaps(b) for b in busy)


def committed_events(calendar):
	"""Events of ``calendar`` the student has committed to, the rule of frontend isCommittedEvent.

	An active row counts when it needs no choice, is the chosen option, or is the only option
	of its category (course, class_type), so a lone precept blocks its time like the export.
	Rows of cancelled sections never count: the section will not meet.
	"""
	events = [
		event
		for event in calendar.calendar_events.filter(is_active=True).select_related("course", "section").order_by("id")
		if not CANCELLED_STATUS.match((event.section.status or "").strip())
	]
	# category -> section ids that are real options (chosen, or with a drawable meeting)
	options: dict[tuple, set[int]] = {}
	for event in events:
		if not event.needs_choice:
			continue
		category = (event.course_id, event.section.class_type)
		entry = options.setdefault(category, set())
		scheduled = event.start_time is not None and COLUMN_TO_DAY.get(event.start_column_index) is not None
		if event.is_chosen or scheduled:
			entry.add(event.section_id)
	return [
		event
		for event in events
		if not event.needs_choice
		or event.is_chosen
		or len(options.get((event.course_id, event.section.class_type), ())) <= 1
	]


def busy_slots_from_events(events) -> list[BusySlot]:
	"""Convert CalendarEvent rows (one row per section per weekday) to BusySlots.

	Events without times or with an unknown weekday column are skipped.
	"""
	busy = []
	seen = set()
	for event in events:
		day = COLUMN_TO_DAY.get(event.start_column_index)
		if day is None or event.start_time is None or event.end_time is None:
			continue
		key = (event.course_id, day, event.start_time, event.end_time)
		if key in seen:
			continue
		seen.add(key)
		label = (event.course.crosslistings or "").split("/")[0].strip() if event.course else ""
		busy.append(
			BusySlot(day=day, start=event.start_time, end=event.end_time, course_pk=event.course_id, label=label)
		)
	return busy
