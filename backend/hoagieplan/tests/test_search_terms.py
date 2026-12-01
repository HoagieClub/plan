"""Search cards list every term a course is offered in, whatever the term filter.

Needs a PostgreSQL test database (the search uses DISTINCT ON):
    uv run python manage.py test hoagieplan.tests.test_search_terms
"""

import json

from django.test import TestCase

from hoagieplan.api.dashboard.search import attach_terms, search_courses_helper
from hoagieplan.models import Course, Department
from hoagieplan.serializers import CourseSerializer


class SearchTermListTests(TestCase):
	@classmethod
	def setUpTestData(cls):
		cos = Department.objects.create(code="COS", name="Computer Science")

		def offering(term, course_id, number, rating=None):
			return Course.objects.create(
				department=cos,
				guid=f"{term}{course_id}",
				course_id=course_id,
				catalog_number=number,
				title=f"COS {number}",
				crosslistings=f"COS {number}",
				quality_of_course=rating,
			)

		# COS 226 runs in Fall 2024, Spring 2026, Fall 2026 and Spring 2027
		for term in ("1274", "1272", "1264", "1252"):
			offering(term, "000226", "226")
		# COS 217 runs in Spring 2026 and Spring 2027 only
		for term in ("1274", "1264"):
			offering(term, "000217", "217")

	def search(self, query, term=None):
		response = search_courses_helper(query, term=term)
		self.assertEqual(response.status_code, 200)
		return {course["crosslistings"]: course for course in json.loads(response.content)["courses"]}

	def test_no_filter_lists_every_term_newest_first(self):
		self.assertEqual(self.search("COS 226")["COS 226"]["terms"], ["1274", "1272", "1264", "1252"])

	def test_exact_search_with_an_older_term_still_lists_newer_terms(self):
		# The case from the PR review: filtered to Spring 2026, COS 226 still shows Fall 2026 and Spring 2027
		self.assertEqual(self.search("COS 226", "1264")["COS 226"]["terms"], ["1274", "1272", "1264", "1252"])

	def test_broad_search_with_an_older_term_still_lists_newer_terms(self):
		results = self.search("COS", "1252")
		self.assertEqual(results["COS 226"]["terms"], ["1274", "1272", "1264", "1252"])

	def test_the_filter_still_decides_which_courses_match(self):
		# COS 217 was not offered in Fall 2024, so a Fall 2024 search leaves it out
		results = self.search("COS", "1252")
		self.assertNotIn("COS 217", results)
		self.assertEqual(self.search("COS", "1264")["COS 217"]["terms"], ["1274", "1264"])

	def test_one_query_for_all_results(self):
		courses = list(Course.objects.filter(guid__startswith="1264").select_related("department"))
		data = CourseSerializer(courses, many=True).data
		with self.assertNumQueries(1):
			result = attach_terms(data, courses)
		self.assertEqual(len(result), len(courses))
