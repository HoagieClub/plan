"""Transcript upload: course ids looked up in a few queries, whatever the number of courses (DEV-681)."""

from django.test import TestCase

from data.transcript_to_json import convert_to_guids, get_course_ids_for_courses
from hoagieplan.models import Course, Department


class TranscriptCourseIdTests(TestCase):
	@classmethod
	def setUpTestData(cls):
		cos = Department.objects.create(code="COS", name="Computer Science")
		egr = Department.objects.create(code="EGR", name="Engineering")
		mat = Department.objects.create(code="MAT", name="Mathematics")

		def course(dept, guid, number, crosslistings):
			return Course.objects.create(
				department=dept,
				guid=guid,
				course_id=guid[4:],
				catalog_number=number,
				title=crosslistings,
				crosslistings=crosslistings,
			)

		course(cos, "1252002051", "126", "COS 126")
		course(cos, "1262002051", "126", "COS 126")
		course(egr, "1262009999", "373", "EGR 373 / COS 173")
		course(mat, "1262001111", "201", "MAT 201")
		# MAT 201 was an older, different course before: the newest offering wins
		course(mat, "1222000001", "201", "MAT 201")
		course(cos, "1262003333", "1730", "COS 1730")

	def test_exact_cross_listed_and_missing_codes(self):
		transcript = {
			"Fall 2025": ["COS 126", "EGR 373", " cos 173 "],
			"Spring 2026": ["MAT 201", "ZZZ 999", "COS 17"],
		}
		self.assertEqual(
			get_course_ids_for_courses(transcript),
			{"COS 126": "002051", "EGR 373": "009999", "COS 173": "009999", "MAT 201": "001111"},
		)

	def test_few_queries_for_a_long_transcript(self):
		transcript = {f"Term {n}": ["COS 126", "EGR 373", "COS 173", "MAT 201", "ZZZ 999"] * 4 for n in range(8)}
		with self.assertNumQueries(3):
			get_course_ids_for_courses(transcript)

	def test_convert_to_guids_reports_missing_courses(self):
		guids, missing = convert_to_guids({"Fall 2025": ["COS 126", "ZZZ 999"], "Spring 2026": ["COS 173"]})
		self.assertEqual(guids, {"Fall 2025": ["1262002051"], "Spring 2026": ["1264009999"]})
		self.assertEqual(missing, ["ZZZ 999"])

	def test_a_reused_number_uses_the_course_offered_that_term(self):
		# MAT 201 in Fall 2021 was the older course 000001, not today's 001111
		guids, missing = convert_to_guids({"Fall 2021": ["MAT 201"], "Fall 2025": ["MAT 201"]})
		self.assertEqual(guids, {"Fall 2021": ["1222000001"], "Fall 2025": ["1262001111"]})
		self.assertEqual(missing, [])

	def test_empty_transcript(self):
		with self.assertNumQueries(0):
			self.assertEqual(get_course_ids_for_courses({"Fall 2025": [], "Spring 2026": ["", "  "]}), {})
