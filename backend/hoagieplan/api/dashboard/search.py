from dataclasses import dataclass
from datetime import time as dtime
from itertools import groupby
from re import IGNORECASE, compile

from django.db.models import Prefetch, Q
from django.http import JsonResponse
from rest_framework.decorators import api_view

from hoagieplan.api.calendar.conflicts import (
	BusySlot,
	busy_slots_from_events,
	committed_events,
	meeting_slots,
	overlaps_busy,
	parse_day_token,
	parse_days,
	WEEKDAYS,
)
from hoagieplan.logger import logger
from hoagieplan.models import (
	AcademicTerm,
	CalendarConfiguration,
	Course,
	Section,
)
from hoagieplan.serializers import (
	CourseSearchSerializer,
	CourseSerializer,
)

TRUTHY_PARAM_VALUES = {"1", "true", "yes"}

DEPT_NUM_SUFFIX_REGEX = compile(r"^[a-zA-Z]{3}\d{3}[a-zA-Z]$", IGNORECASE)
DEPT_NUM_REGEX = compile(r"^[a-zA-Z]{3}\d{1,4}$", IGNORECASE)
DEPT_ONLY_REGEX = compile(r"^[a-zA-Z]{1,3}$", IGNORECASE)
NUM_SUFFIX_ONLY_REGEX = compile(r"^\d{3}[a-zA-Z]$", IGNORECASE)
NUM_ONLY_REGEX = compile(r"^\d{1,4}$", IGNORECASE)
GRADING_OPTIONS = {
	"A-F": ["FUL", "GRD", "NAU", "NPD"],
	"P/D/F": ["PDF", "FUL", "NAU"],
	"Audit": ["FUL", "PDF", "ARC", "NGR", "NOT", "NPD", "YR"],
}

# A search with no text but with filters can match a whole term's catalog. Cap what we
# serialize; the response says when it was cut so the UI can ask for more text.
FILTER_ONLY_RESULT_LIMIT = 500
# Accepted values of the sort parameter (None: the default course-number order)
SORT_OPTIONS = (None, "rating")
# Longer search text is cut before any parsing (course codes and titles are far shorter)
MAX_QUERY_CHARS = 200
# Calendar ids in no_conflict_with=id:<n>
MAX_ID_DIGITS = 18


class SearchParamError(ValueError):
	"""A query parameter could not be understood.

	``user_message`` is written by our own validation and safe to show users; responses use it
	instead of the exception text itself.
	"""

	def __init__(self, user_message: str):
		super().__init__(user_message)
		self.user_message = user_message


def make_sort_key(dept):
	def sort_key(course):
		crosslistings = course["crosslistings"] or ""
		if len(dept) >= 3:
			start_index = crosslistings.lower().find(dept.lower())
			if start_index != -1:
				return crosslistings[start_index:]
		return crosslistings

	return sort_key


def normalize_title(title):
	"""Compare course titles ignoring case and spacing."""
	return " ".join((title or "").split()).casefold()


def offering_rows(course_objects):
	"""Every offering of these courses (course_id, guid, rating, title), newest first: one query."""
	course_ids = [c.course_id for c in course_objects]
	return list(
		Course.objects.filter(course_id__in=course_ids)
		.values_list("course_id", "guid", "quality_of_course", "title")
		.order_by("-guid")
	)


def ratings_by_course(rows):
	"""course_id -> [(term_code, rating, normalized title)] for rated offerings, newest first."""
	ratings: dict[str, list[tuple[str, float, str]]] = {}
	for course_id, guid, rating, title in rows:
		if guid and rating:  # None and 0 both mean "no rating"
			ratings.setdefault(course_id, []).append((guid[:4], rating, normalize_title(title)))
	return ratings


def effective_rating(course_id, guid, title, own_rating, ratings):
	"""The rating search shows, and its term (see attach_terms); (None, None) when there is none."""
	own_term = (guid or "")[:4]
	if own_rating:
		return own_rating, own_term or None
	own_title = normalize_title(title)
	for term_code, past_rating, past_title in ratings.get(course_id, []):
		# The newest rating from this offering's term or before (never a later one),
		# from an offering with the same title
		if (not own_term or term_code <= own_term) and past_title == own_title:
			return past_rating, term_code
	return None, None


def natural_key(text):
	"""Sort key that orders numbers by value ("COS 99" before "COS 126"), case-insensitively."""
	key = []
	for is_digit, chars in groupby(text or "", str.isdigit):
		part = "".join(chars)
		key.append((1, int(part), "") if is_digit else (0, 0, part.casefold()))
	return key


def sort_by_rating(courses, ratings):
	"""High to low by the rating the cards show (with the earlier-term fallback), unrated last, ties by code."""

	def key(course):
		rating, _ = effective_rating(course.course_id, course.guid, course.title, course.quality_of_course, ratings)
		return (rating is None, -(rating or 0), natural_key(course.crosslistings))

	return sorted(courses, key=key)


def attach_terms(serialized_courses, course_objects, max_term=None, rows=None):
	"""Bulk-fetch each course's offerings and add ``terms``, ``rating`` and ``rating_term``.

	One query for all results (no N+1): every offering's guid and rating, newest first.

	- ``terms``: the term codes the course was offered in, newest first. Independent of
	  which offering was serialized, so a course whose rated offering is old still lists
	  its newer terms.
	- ``rating`` / ``rating_term``: the serialized offering's own rating and term when it
	  has one; otherwise the most recent rating of the same course from an earlier term
	  (a term not evaluated yet, e.g. the upcoming one, has no ratings), but only from an
	  offering with the same title (case and spacing ignored), so a topics course never
	  borrows another topic's rating. A stored 0 counts as no rating. Both are None when
	  there is nothing to show.

	Args:
	    serialized_courses: Serialized course dicts to add the keys to.
	    course_objects: The Course instances that were serialized.
	    max_term: Optional term code. If given, later terms are left out, so a
	        search filtered to a term lists that term and the ones before it.
	    rows: ``offering_rows(course_objects)`` when the caller already has them (sort=rating).

	"""
	if rows is None:
		rows = offering_rows(course_objects)
	terms_map: dict[str, list[str]] = {}
	for course_id, guid, _rating, _title in rows:
		if not guid or (max_term and guid[:4] > str(max_term)):
			continue
		terms_map.setdefault(course_id, []).append(guid[:4])
	ratings_map = ratings_by_course(rows)
	result = []
	for item in serialized_courses:
		item = dict(item)
		item["terms"] = terms_map.get(item["course_id"], [])
		item["rating"], item["rating_term"] = effective_rating(
			item["course_id"], item.get("guid"), item.get("title"), item.get("quality_of_course"), ratings_map
		)
		result.append(item)
	return result


# Distribution area codes (current, plus older ones still on past offerings)
DISTRIBUTION_AREAS = frozenset({"CD", "EC", "EM", "HA", "LA", "QCR", "SA", "SEL", "SEN", "QR", "STL", "STN"})


def distribution_condition(param):
	"""Match courses that count for ANY of the comma-separated areas in ``param``.

	``distribution_area_short`` can list options, e.g. "CD or EC" (the student picks one), so
	a course matches when any of its options is one of the requested areas. Areas are
	matched as whole words, so "EC" never matches inside another code. Tokens that are not
	area codes (e.g. "OR") are ignored; when none is valid, nothing matches (the filter is
	never silently dropped).
	"""
	areas = [area.strip().upper() for area in param.split(",")]
	areas = [area for area in areas if area in DISTRIBUTION_AREAS]
	if not areas:
		return Q(pk__in=[])
	condition = Q()
	for area in areas:
		condition |= Q(distribution_area_short__iregex=rf"(^|[^A-Za-z]){area}([^A-Za-z]|$)")
	return condition


# When only one bound is given, the other is 8:30 AM / 11 PM.
# Princeton has no meetings before 8:30 and almost none after 11 PM, so they rarely matter.
DEFAULT_START_TIME = dtime(8, 30)
DEFAULT_END_TIME = dtime(23, 0)


def parse_time_param(name, value):
	"""Parse an ``HH:MM`` or ``HH:MM:SS`` query parameter. Empty means not given."""
	if not value:
		return None
	try:
		parsed = dtime.fromisoformat(value)
	except ValueError as error:
		raise SearchParamError(f"Invalid {name} time. Use HH:MM, for example 10:00.") from error
	# 10:00+05:00 or 12:00Z: an offset can't be compared with the naive class times (was a 500)
	if parsed.tzinfo is not None:
		raise SearchParamError(f"Invalid {name} time. Use HH:MM without a time zone.")
	return parsed


def parse_days_param(value):
	"""Parse ``days=M,W,F``. Empty means unconstrained; unknown tokens are an error."""
	if value is None or not any(t.strip() for t in value.split(",")):
		return None
	unknown = [t.strip() for t in value.split(",") if t.strip() and parse_day_token(t) is None]
	if unknown:
		raise SearchParamError(f"Invalid days. Use a comma separated list of {', '.join(WEEKDAYS)}.")
	return parse_days(value)


def course_fits_time_constraint(course, start_time, end_time, term_id=None, days=None, busy=None):
	"""Check that every section type has a section meeting inside the window, on ``days`` and clear of ``busy``.

	Built on PR #385's time filter: the same loop over sections and their meetings.
	Per class_type (precepts and labs count), with a default for a missing bound (8:30 AM /
	11 PM), days and calendar conflicts. TBA meetings never fail; a time/day search also needs
	one fitting section with a real meeting, and there a TBA section counts for its type only when
	the type has no scheduled section.
	Reads the prefetched ``section_set`` so it never queries per course.
	"""
	start_time, end_time = _with_default_bounds(start_time, end_time)
	has_window = start_time is not None or end_time is not None or days is not None
	others = [b for b in busy or [] if b.course_pk != course.pk]
	sections = _term_sections(course, term_id)
	if not sections:
		return False

	fits_by_type = {}
	# Per type: does a scheduled section fit, does a TBA one, and does the type have scheduled sections
	scheduled_fits_by_type = {}
	has_scheduled_by_type = {}
	for section in sections:
		class_type = section.class_type or "Unknown"
		section_fits, scheduled = _section_fit(section, start_time, end_time, days, others)
		fits_by_type[class_type] = fits_by_type.get(class_type, False) or section_fits
		scheduled_fits_by_type[class_type] = scheduled_fits_by_type.get(class_type, False) or (
			section_fits and scheduled
		)
		has_scheduled_by_type[class_type] = has_scheduled_by_type.get(class_type, False) or scheduled

	if has_window:
		# In a time/day window a TBA section stands in for its type only when the type has no
		# scheduled section at all (precept times announced late); otherwise a scheduled one must fit
		for class_type, has_scheduled in has_scheduled_by_type.items():
			if has_scheduled:
				fits_by_type[class_type] = scheduled_fits_by_type[class_type]
	scheduled_fit = any(scheduled_fits_by_type.values())

	return all(fits_by_type.values()) and (scheduled_fit or not has_window)


def _with_default_bounds(start_time, end_time):
	"""A missing bound takes the default (8:30 AM / 11 PM), when the other one is given."""
	if start_time is None and end_time is None:
		return None, None
	return start_time or DEFAULT_START_TIME, end_time or DEFAULT_END_TIME


def _term_sections(course, term_id):
	"""The course's sections in the term (sections without a term always count)."""
	return [s for s in course.section_set.all() if term_id is None or s.term_id is None or s.term_id == term_id]


def _slot_fits(slot, start_time, end_time, days, others):
	"""One meeting slot inside the window, on an allowed day and clear of the busy slots."""
	return not (
		(start_time is not None and slot.start < start_time)
		or (end_time is not None and slot.end > end_time)
		or (days is not None and slot.day not in days)
		or overlaps_busy(slot, others)
	)


def _section_fit(section, start_time, end_time, days, others):
	"""(every slot of the section fits, the section has at least one scheduled slot). TBA fits."""
	section_fits = True
	scheduled = False
	for meeting in section.classmeeting_set.all():
		for slot in meeting_slots(meeting):
			scheduled = True
			if not _slot_fits(slot, start_time, end_time, days, others):
				section_fits = False
	return section_fits, scheduled


@dataclass
class ScheduleFilter:
	"""Schedule filters applied after the DB query, one course at a time (course_fits_time_constraint)."""

	start: dtime | None = None
	end: dtime | None = None
	days: frozenset[str] | None = None
	busy: list[BusySlot] | None = None
	term_id: int | None = None

	@property
	def active(self):
		return self.start is not None or self.end is not None or self.days is not None or self.busy is not None

	def course_fits(self, course):
		return course_fits_time_constraint(course, self.start, self.end, self.term_id, self.days, self.busy)

	def apply(self, courses):
		if not self.active:
			return courses
		return [course for course in courses if self.course_fits(course)]


def resolve_calendar(user, value, term):
	"""Look up the requesting user's calendar ``id:<n>``; other users' calendars are not found."""
	if user is None or not getattr(user, "is_authenticated", False):
		raise SearchParamError("Sign in to filter by your calendar.")
	# ASCII digits only and a sane length ("id:²" passed isdigit and then failed int(): a 500)
	digits = value[3:]
	if not (value.startswith("id:") and digits.isascii() and digits.isdigit() and len(digits) <= MAX_ID_DIGITS):
		raise SearchParamError("Use id:<calendar id>.")
	calendar = CalendarConfiguration.objects.filter(user=user, id=int(value[3:])).select_related("term").first()
	if calendar is None:
		raise LookupError("Calendar not found.")
	if term and calendar.term and str(calendar.term.term_code) != str(term):
		raise SearchParamError("That calendar belongs to a different term.")
	return calendar


@api_view(["GET"])
def search_courses(request):
	"""Handle search queries for courses.

	Query parameters (all optional):
	    course: free text (department, number, code or title words).
	    term: term code, e.g. 1274.
	    distribution, level, grading: comma separated lists.
	    start, end: HH:MM; every section type needs a section meeting inside the window.
	    days: weekdays (M,T,W,Th,F); every section type needs a section meeting only on these days.
	    no_conflict_with: ``id:<calendar id>`` of the user's calendar; keep courses that fit around
	        its committed sections.
	    include_sections: 1/true/yes adds each result's term sections and meetings (CourseSearchSerializer).
	    sort: ``rating`` orders by the rating the cards show, high to low, unrated last.
	        Applied before the result cap. Default: the department-aware course-number order.

	With no ``course`` text, results come only with a schedule filter, capped at
	FILTER_ONLY_RESULT_LIMIT (``truncated`` says if more matched).
	"""
	if request.method != "GET":
		return JsonResponse({"error": "Method not allowed"}, status=405)
	# A NUL byte can't go into a database query (PostgreSQL rejects it: a 500 before)
	if any("\x00" in value for value in request.GET.values()):
		return JsonResponse({"error": "Invalid characters in the search."}, status=400)

	query = request.GET.get("course", None)
	term = request.GET.get("term", None)
	distribution = request.GET.get("distribution", None)
	levels = request.GET.get("level")
	grading_options = request.GET.get("grading")
	start_time_str = request.GET.get("start", None)
	end_time_str = request.GET.get("end", None)
	# A repeated days parameter (days=M&days=W) means all of them, not just the last one
	days_values = request.GET.getlist("days")
	days_str = ",".join(days_values) if days_values else None
	no_conflict_with = (request.GET.get("no_conflict_with") or "").strip()
	include_sections = request.GET.get("include_sections", "").lower() in TRUTHY_PARAM_VALUES
	sort = request.GET.get("sort") or None
	if sort not in SORT_OPTIONS:
		return JsonResponse({"error": "Invalid sort. Use sort=rating or leave it out."}, status=400)

	try:
		schedule_filter = build_schedule_filter(start_time_str, end_time_str, days_str)
		if no_conflict_with:
			calendar = resolve_calendar(request.user, no_conflict_with, term)
			term = term or (calendar.term.term_code if calendar.term else None)
			schedule_filter.busy = busy_slots_from_events(committed_events(calendar))
	except SearchParamError as error:
		return JsonResponse({"error": error.user_message}, status=400)
	except LookupError:
		return JsonResponse({"error": "Calendar not found."}, status=404)

	has_text = bool(query and query.strip())
	# Text-free search only for schedule filters. Distribution/level/grading alone stay
	# empty: they are persisted in the browser and would otherwise load hundreds of courses on mount.
	if not has_text and not schedule_filter.active:
		return JsonResponse({"courses": []})

	return search_courses_helper(
		query or "",
		term,
		distribution,
		levels,
		grading_options,
		schedule_filter=schedule_filter,
		include_sections=include_sections,
		sort=sort,
	)


def build_schedule_filter(start_time_str=None, end_time_str=None, days_str=None):
	start = parse_time_param("start", start_time_str)
	end = parse_time_param("end", end_time_str)
	if start is not None and end is not None and start >= end:
		raise SearchParamError("The start time must be before the end time.")
	return ScheduleFilter(start=start, end=end, days=parse_days_param(days_str))


def course_queryset(prefetch_sections):
	"""Return the base Course queryset for search.

	Sections (with their term) and meetings are prefetched only when the response
	(include_sections) or a schedule filter needs them, so neither ever queries per course
	and plain searches don't load every section of every result.
	"""
	queryset = Course.objects.select_related("department").prefetch_related("instructors")
	if prefetch_sections:
		queryset = queryset.prefetch_related(
			Prefetch("section_set", queryset=Section.objects.select_related("term")),
			"section_set__classmeeting_set",
		)
	return queryset


def _course_queryset(conditions, with_rating, exclude_ids=None, prefetch_sections=False):
	"""Most recent matching offering per course_id."""
	qs = course_queryset(prefetch_sections).filter(conditions)
	if with_rating:
		qs = qs.filter(quality_of_course__isnull=False)
	if exclude_ids:
		qs = qs.exclude(course_id__in=exclude_ids)
	return qs.order_by("course_id", "-guid").distinct("course_id")


def _rated_then_unrated(conditions, prefetch_sections=False):
	"""Courses whose latest rated offering matches, then courses with no rated offering."""
	with_rating = list(_course_queryset(conditions, with_rating=True, prefetch_sections=prefetch_sections))
	rated_ids = {course.course_id for course in with_rating}
	without_rating = list(
		_course_queryset(conditions, with_rating=False, exclude_ids=rated_ids, prefetch_sections=prefetch_sections)
	)
	return with_rating + without_rating


def parse_course_query(query):
	"""Split search text into (dept, num, search_key): "COS226" -> ("COS", "226", "COS 226").

	No regex splitting on user input: whitespace removed by str.split, and once an anchored,
	bounded pattern has matched (three letters, then the number) the parts are plain slices.
	"""
	trimmed_query = "".join(query.split())[:MAX_QUERY_CHARS]
	if DEPT_NUM_SUFFIX_REGEX.match(trimmed_query) or DEPT_NUM_REGEX.match(trimmed_query):
		dept = trimmed_query[:3]
		num = trimmed_query[3:]
		return dept, num, dept + " " + num
	if NUM_ONLY_REGEX.match(trimmed_query) or NUM_SUFFIX_ONLY_REGEX.match(trimmed_query):
		return "", trimmed_query, trimmed_query
	if trimmed_query:
		return trimmed_query, "", trimmed_query
	return "", "", ""


def filter_conditions(term, distribution, levels, grading_options):
	"""The term, distribution, level and grading filters as one Q. Invalid grading: SearchParamError."""
	query_conditions = Q()

	if term:
		query_conditions &= Q(guid__startswith=term)

	if distribution:
		query_conditions &= distribution_condition(distribution)

	if levels:
		level_query = Q()
		for level in levels.split(","):
			level_query |= Q(catalog_number__startswith=level)
			# A cross-listed course counts at a level when any of its listings is at that level
			# ("COS 226 / EGR 326" is in 300 too). Digits only go into the pattern
			if len(level) == 1 and level.isascii() and level.isdigit():
				level_query |= Q(crosslistings__iregex=rf"(^|[^A-Za-z0-9])[A-Za-z]{{2,4}} ?{level}[0-9]")
		query_conditions &= level_query

	if grading_options:
		grading_filters = []
		for grading in grading_options.split(","):
			if grading not in GRADING_OPTIONS:
				raise SearchParamError(f"Invalid grading. Use {', '.join(GRADING_OPTIONS)}.")
			grading_filters += GRADING_OPTIONS[grading]
		grading_query = Q()
		for grading in grading_filters:
			grading_query |= Q(grading_basis__iexact=grading)
		query_conditions &= grading_query

	return query_conditions


def _results_payload(courses, has_text, sort, dept, term, serializer_class):
	"""Sort, cap (text-free searches only) and serialize the matching courses."""
	truncated = False
	total = len(courses)
	rows = None
	if sort == "rating":
		# Before the cap, so a capped search returns the top-rated courses
		rows = offering_rows(courses)
		courses = sort_by_rating(courses, ratings_by_course(rows))
	elif not has_text:
		courses.sort(key=lambda c: c.crosslistings or "")
	if not has_text and total > FILTER_ONLY_RESULT_LIMIT:
		courses = courses[:FILTER_ONLY_RESULT_LIMIT]
		truncated = True

	serialized_courses = serializer_class(courses, many=True)
	with_terms = attach_terms(serialized_courses.data, courses, term, rows=rows)
	sorted_data = with_terms if sort == "rating" else sorted(with_terms, key=make_sort_key(dept))
	payload = {"courses": sorted_data}
	if truncated:
		payload["truncated"] = True
		payload["total"] = total
	return payload


def search_courses_helper(
	query,
	term=None,
	distribution=None,
	levels=None,
	grading_options=None,
	start_time_str=None,
	end_time_str=None,
	days_str=None,
	schedule_filter=None,
	include_sections=False,
	sort=None,
):
	"""Run a course search. ``schedule_filter`` wins over the raw start/end/days strings.

	``include_sections`` switches to CourseSearchSerializer, which adds each result's term
	sections and meeting times.
	"""
	try:
		if schedule_filter is None:
			schedule_filter = build_schedule_filter(start_time_str, end_time_str, days_str)
	except SearchParamError as error:
		return JsonResponse({"error": error.user_message}, status=400)
	serializer_class = CourseSearchSerializer if include_sections else CourseSerializer
	prefetch_sections = include_sections or schedule_filter.active

	# The cap reaches every use of the text, the title match included
	query = (query or "")[:MAX_QUERY_CHARS]
	dept, num, search_key = parse_course_query(query)
	has_text = bool(search_key)
	try:
		query_conditions = filter_conditions(term, distribution, levels, grading_options)
	except SearchParamError as error:
		return JsonResponse({"error": error.user_message}, status=400)

	if not has_text and not schedule_filter.active:
		# Nothing to search for: never dump the whole catalog
		return JsonResponse({"courses": []})

	try:
		if schedule_filter.active and term:
			schedule_filter.term_id = (
				AcademicTerm.objects.filter(term_code=str(term)).values_list("id", flat=True).first()
			)

		if has_text:
			filtered_query = query_conditions
			filtered_query &= Q(department__code__iexact=dept)
			filtered_query &= Q(catalog_number__iexact=num)
			exact_match_course = schedule_filter.apply(_rated_then_unrated(filtered_query, prefetch_sections))

			if exact_match_course:
				# If an exact match is found, return only that course
				serialized_course = serializer_class(exact_match_course, many=True)
				courses_data = attach_terms(serialized_course.data, exact_match_course, term)
				return JsonResponse({"courses": courses_data})

		filtered_query = query_conditions
		if has_text and len(search_key) > 3:
			# Every word of the text in the title, in any order ("algebra linear" finds Linear Algebra)
			title_match = Q()
			for word in query.split():
				title_match &= Q(title__icontains=word)
			filtered_query &= Q(crosslistings__icontains=search_key) | title_match
		elif has_text:
			filtered_query &= Q(crosslistings__icontains=search_key)

		courses = schedule_filter.apply(_rated_then_unrated(filtered_query, prefetch_sections))
		if not courses:
			return JsonResponse({"courses": []})
		return JsonResponse(_results_payload(courses, has_text, sort, dept, term, serializer_class))
	except Exception as e:
		logger.error(f"An error occurred while searching for courses: {e}", exc_info=True)
		return JsonResponse({"error": "Internal Server Error"}, status=500)
