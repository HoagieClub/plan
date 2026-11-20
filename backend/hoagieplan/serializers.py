from rest_framework import serializers

from .models import CalendarConfiguration, CalendarEvent, ClassMeeting, Course, Section


class ClassMeetingSerializer(serializers.ModelSerializer):
	class Meta:
		model = ClassMeeting
		fields = (
			"meeting_number",
			"start_time",
			"end_time",
			"room",
			"days",
			"building_name",
		)


class SectionSerializer(serializers.ModelSerializer):
	# Nested ClassMeetingSerializer to include meeting details in the section data
	class_meetings = ClassMeetingSerializer(source="classmeeting_set", many=True, read_only=True)

	class Meta:
		model = Section
		fields = (
			"id",
			"class_number",
			"class_type",
			"class_section",
			"track",
			"seat_reservations",
			"capacity",
			"status",
			"enrollment",
			"class_meetings",
		)


class CourseSerializer(serializers.ModelSerializer):
	department_code = serializers.CharField(source="department.code", read_only=True)
	instructors = serializers.StringRelatedField(many=True, read_only=True)

	class Meta:
		model = Course
		fields = (
			"guid",
			"course_id",
			"catalog_number",
			"title",
			"description",
			"drop_consent",
			"add_consent",
			"web_address",
			"transcript_title",
			"long_title",
			"distribution_area_long",
			"distribution_area_short",
			"reading_writing_assignment",
			"grading_basis",
			"reading_list",
			"department_code",
			"crosslistings",
			"quality_of_course",
			"instructors",
		)


class CourseSearchSerializer(CourseSerializer):
	"""Course plus a slim list of its sections and meeting times for the course's own term.

	Used only by the search endpoint when the caller asks for sections (the calendar
	uses them to preview a course, check conflicts before it is added, and show it at once
	when "+" is pressed: status and room are what its calendar blocks need), so the
	other endpoints that use CourseSerializer keep their payload size.

	Expects ``section_set`` (with ``term`` and ``classmeeting_set``) to be prefetched.
	The filtering and sorting below run in memory, so they add no queries.
	"""

	sections = serializers.SerializerMethodField()

	class Meta(CourseSerializer.Meta):
		fields = (*CourseSerializer.Meta.fields, "sections")

	def get_sections(self, course):
		term_code = course.guid[:4] if course.guid else None
		sections = [
			section
			for section in course.section_set.all()
			if term_code is None or section.term is None or section.term.term_code == term_code
		]
		sections.sort(key=lambda section: (section.class_type or "", section.class_section or ""))
		return [
			{
				"id": section.id,
				"class_type": section.class_type,
				"class_section": section.class_section,
				"status": section.status,
				"class_meetings": [
					{
						"days": meeting.days,
						"start_time": meeting.start_time.isoformat() if meeting.start_time else None,
						"end_time": meeting.end_time.isoformat() if meeting.end_time else None,
						"room": meeting.room,
						"building_name": meeting.building_name,
					}
					for meeting in sorted(section.classmeeting_set.all(), key=lambda meeting: meeting.id)
				],
			}
			for section in sections
		]


# Calendar (temporary serializer)
class CalendarClassMeetingSerializer(serializers.ModelSerializer):
	start_time = serializers.TimeField()
	end_time = serializers.TimeField()

	class Meta:
		model = ClassMeeting
		fields = (
			"section_id",
			"meeting_number",
			"start_time",
			"end_time",
			"days",
			"room",
			"building_name",
		)


# May be deprecated due to new serializers below?
class CalendarSectionSerializer(serializers.ModelSerializer):
	class_meetings = CalendarClassMeetingSerializer(source="classmeeting_set", many=True, read_only=True)

	class Meta:
		model = Section
		fields = (
			"class_number",
			"class_section",
			"class_type",
			"class_meetings",
		)


class CalendarEventSerializer(serializers.ModelSerializer):
	calendar = serializers.IntegerField(source="calendar_configuration.id", read_only=True)
	course = CourseSerializer(read_only=True)
	section = SectionSerializer(read_only=True)

	class Meta:
		model = CalendarEvent
		fields = [
			"id",
			"calendar",
			"course",
			"section",
			"start_time",
			"end_time",
			"start_column_index",
			"is_active",
			"needs_choice",
			"is_chosen",
		]


class CalendarConfigurationSerializer(serializers.ModelSerializer):
	calendar_events = CalendarEventSerializer(many=True, read_only=True)

	class Meta:
		model = CalendarConfiguration
		fields = ["id", "user", "name", "term", "calendar_events"]
		read_only_fields = ["id", "user"]
