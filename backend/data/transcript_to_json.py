import re

import pdfplumber

from hoagieplan.models import Course

TERMS = {
	"Spring 2027": "1274",
	"Fall 2026": "1272",
	"Spring 2026": "1264",
	"Fall 2025": "1262",
	"Spring 2025": "1254",
	"Fall 2024": "1252",
	"Spring 2024": "1244",
	"Fall 2023": "1242",
	"Spring 2023": "1234",
	"Fall 2022": "1232",
	"Spring 2022": "1224",
	"Fall 2021": "1222",
	"Spring 2021": "1214",
	"Fall 2020": "1212",
}

# Converts a transcript_pdf_path into a dictionary object of courses
# Sample output: {"Fall 2021": ["COS 126", "CWR 201", "ECO 312", "EGR 301"],
# "Spring 2022": ["COS 226", "MAT 217", "MAT 378", "ORF 309", "WRI 192"],
# "Fall 2022": ["COS 217", "COS 511", "MAT 320", "ORF 405"],
# "Spring 2023": ["COS 240", "GER 211", "MAT 325", "ORF 307", "PHI 301",],
# "Fall 2023": ["COS 333", "COS 514", "ORF 526", "POL 210"],
# "Spring 2024": ["COS 398", "COS 418", "ENG 319", "ORF 515", "ORF 523",],
# "Fall 2024": ["ART 335", "COS 326", "COS 433", "ORF 418"]}


def transcript_to_json(transcript_pdf_path):
	class_output = {}
	with pdfplumber.open(transcript_pdf_path) as pdf:
		total_lines = []
		for _, page in enumerate(pdf.pages, start=1):
			lines = page.extract_text().splitlines()
			total_lines.extend(lines)
		currentTerm = ""
		currentTermClasses = []
		for i in range(len(total_lines)):
			curr_line = total_lines[i]
			if "Fall" in curr_line or "Spring" in curr_line or "Summer" in curr_line:
				# Only save previous term's classes if it wasn't a summer term
				if len(currentTermClasses) != 0 and "Summer" not in currentTerm:
					class_output[currentTerm] = currentTermClasses

				currentTermClasses = []
				# Only set currentTerm if it's not a summer term
				if "Summer" not in curr_line:
					currentTerm = get_current_term(total_lines[i])
				else:
					currentTerm = ""  # Reset term if it's summer

			# Only process classes if we're not in a summer term
			row = curr_line.split(" ")
			if (
				currentTerm
				and len(row) >= 2
				and row[0].upper() == row[0]
				and len(row[0]) == 3
				and row[1].isnumeric()
				and row[0] != "ID:"
			):
				currClass = row[0] + " " + row[1]
				currentTermClasses.append(currClass)

		# Only save final term if it's not summer
		if currentTerm and "Summer" not in currentTerm:
			class_output[currentTerm] = currentTermClasses

	return class_output


# Returns the current term given the entire year and semester string
# get_current_term("2021-2022 Fall") --> "Fall 2021"
# get_current_term("2021-2022 Spring") --> "Spring 2022"
def get_current_term(year_and_semester_string: str) -> str:
	semester_info_list = year_and_semester_string.split(" ")
	semester = semester_info_list[1]
	year = semester_info_list[0].split("-")[0] if semester == "Fall" else semester_info_list[0].split("-")[1]
	current_term = semester + " " + year
	return current_term


# Every offering (guid, course_id) of each course code, newest first, found in at most three
# queries however many courses the transcript has (it used to be one search per course).
# Ex: {"COS 126": [("1262002051", "002051"), ("1252002051", "002051")]}
def get_offerings_for_codes(codes):
	codes = {code.strip().upper() for code in codes if code and code.strip()}
	offerings = {}
	if not codes:
		return offerings

	def add(code, row):
		offerings.setdefault(code, []).append((row["guid"], row["course_id"]))

	# 1. Courses listed under this code alone ("COS 126")
	for row in (
		Course.objects.filter(crosslistings__in=codes).order_by("-guid").values("guid", "crosslistings", "course_id")
	):
		add(row["crosslistings"].strip().upper(), row)

	# 2. The code is the course's own department and number ("EGR 373" of "EGR 373 / COS 173")
	parsed = {}
	for code in codes - offerings.keys():
		match = re.match(r"^([A-Z]{3})\s+([0-9]{3}[A-Z]?)$", code)
		if match:
			parsed[code] = (match.group(1), match.group(2))
	if parsed:
		rows = (
			Course.objects.filter(
				department__code__in={dept for dept, _ in parsed.values()},
				catalog_number__in={number for _, number in parsed.values()},
			)
			.order_by("-guid")
			.values("guid", "department__code", "catalog_number", "course_id")
		)
		for row in rows:
			code = f"{row['department__code'].upper()} {str(row['catalog_number']).upper()}"
			if code in parsed:
				add(code, row)

	# 3. Any other listing of a cross-listed course ("COS 173" of "EGR 373 / COS 173"): one regex
	# over cross-listed courses only, matched as a whole entry so "COS 17" never matches "COS 173"
	remaining = [code for code in parsed if code not in offerings]
	if remaining:
		pattern = r"(^|/)\s*(" + "|".join(re.escape(code) for code in remaining) + r")\s*(/|$)"
		rows = (
			Course.objects.filter(crosslistings__contains="/", crosslistings__iregex=pattern)
			.order_by("-guid")
			.values("guid", "crosslistings", "course_id")
		)
		for row in rows:
			listed = {part.strip().upper() for part in row["crosslistings"].split("/")}
			for code in remaining:
				if code in listed:
					add(code, row)

	return offerings


# course_id of each course on the transcript ("COS 126" -> "002051"), newest offering; a course
# that cannot be found is left out
def get_course_ids_for_courses(transcript_dict):
	codes = [course for courses in transcript_dict.values() for course in courses]
	return {code: found[0][1] for code, found in get_offerings_for_codes(codes).items()}


# The course_id for a code taken in a given term: the one offered that term when there is one
# (course numbers are reused, e.g. freshman seminars), else the newest
def pick_course_id(found, term_code):
	for guid, course_id in found:
		if guid.startswith(term_code):
			return course_id
	return found[0][1]


# Returns course_guid from the semester and course_id
def get_course_guid(semester, course_id):
	return TERMS[semester] + course_id


# Convert transcript_dict into using guids
def convert_to_guids(transcript_dict):
	new_transcript_dict = {}
	missing_courses = []

	offerings = get_offerings_for_codes(course for courses in transcript_dict.values() for course in courses)

	for semester, courses in transcript_dict.items():
		courses_guids = []
		for course in courses:
			found = offerings.get(course.strip().upper())
			course_id = pick_course_id(found, TERMS[semester]) if found else None
			if course_id is None:
				missing_courses.append(course)
				continue
			course_guid = get_course_guid(semester, course_id)
			courses_guids.append(course_guid)
		new_transcript_dict[semester] = courses_guids

	return new_transcript_dict, missing_courses


def main():

	pdf_url = "George_Transcript.pdf"
	transcript_json = transcript_to_json(pdf_url)

	correct_json = {
		"Fall 2021": ["COS 126", "CWR 201", "ECO 312", "EGR 301"],
		"Spring 2022": ["COS 226", "MAT 217", "MAT 378", "ORF 309", "WRI 192"],
		"Fall 2022": ["COS 217", "COS 511", "MAT 320", "ORF 405"],
		"Spring 2023": [
			"COS 240",
			"GER 211",
			"MAT 325",
			"ORF 307",
			"PHI 301",
		],
		"Fall 2023": ["COS 333", "COS 514", "ORF 526", "POL 210"],
		"Spring 2024": [
			"COS 398",
			"COS 418",
			"ENG 319",
			"ORF 515",
			"ORF 523",
		],
		"Fall 2024": ["ART 335", "COS 326", "COS 433", "ORF 418"],
	}

	assert transcript_json == correct_json

	transcript_dict, missing_courses = convert_to_guids(transcript_json)
	print(transcript_dict)
	print(missing_courses)


if __name__ == "__main__":
	main()
