from django.http import JsonResponse
from rest_framework.decorators import api_view
from data.transcript_to_json import transcript_to_json, convert_to_guids
from hoagieplan.api.dashboard.requirements import update_transcript_courses_helper
from hoagieplan.logger import logger


@api_view(["POST"])
def upload_file(request):
	if "file" not in request.FILES:
		return JsonResponse({"error": "No file uploaded"}, status=400)

	uploaded_file = request.FILES["file"]
	logger.info("Transcript upload received")

	# Validate file type
	if not uploaded_file.name.lower().endswith(".pdf"):
		return JsonResponse({"error": "Please upload a PDF file"}, status=400)

	# Convert transcript PDF to JSON
	try:
		json_data = transcript_to_json(uploaded_file)

		# Check if the JSON data looks like a transcript
		if not json_data or not isinstance(json_data, dict):
			return JsonResponse({"error": "Invalid transcript format"}, status=400)

		# Check if it has at least one semester with courses
		has_valid_semesters = any(isinstance(courses, list) and len(courses) > 0 for courses in json_data.values())
		if not has_valid_semesters:
			return JsonResponse({"error": "No valid courses found in transcript"}, status=400)

		transcript_output, missing_courses = convert_to_guids(json_data)
		# Nothing matched: keep the plan instead of replacing it with nothing
		if not any(transcript_output.values()):
			return JsonResponse(
				{
					"error": "None of the courses in this transcript could be matched.",
					"missing_courses": missing_courses,
				},
				status=400,
			)

		if missing_courses:
			logger.warning("Transcript upload: %d course(s) could not be matched", len(missing_courses))

	except Exception as e:
		# Only the exception type: its text can quote the transcript
		logger.warning("Transcript upload: could not read the transcript (%s)", type(e).__name__)
		return JsonResponse(
			{"error": "Failed to process transcript. Please ensure you uploaded a valid transcript PDF."}, status=500
		)

	# Simulate an HTTP request with correct JSON structure
	try:
		# The courses convert_to_guids could not match are reported in the success message too
		response = update_transcript_courses_helper(request.user, transcript_output, unmatched=missing_courses)

		logger.info("Transcript upload processed")
		return response

	except Exception as e:
		logger.warning("Transcript upload: could not add the courses (%s)", type(e).__name__)
		return JsonResponse({"error": "Failed to add courses"}, status=500)
