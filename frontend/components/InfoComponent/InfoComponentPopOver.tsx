import React, {
	useEffect,
	useId,
	useMemo,
	useRef,
	useState,
	type CSSProperties,
	type FC,
	type ReactNode,
} from 'react';

import { Tooltip } from '@mui/joy';
import { CircularProgress, Rating } from '@mui/material';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { createPortal } from 'react-dom';

import { ReviewMenu } from '@/components/ReviewMenu';
import { CourseDetailSection } from '@/components/ui/CourseDetailSection';
import { CourseSetup } from '@/components/ui/CourseSetup';
import { ExternalLink } from '@/components/ui/ExternalLink';
import { GradingBreakdown } from '@/components/ui/GradingBreakdown';
import { SectionTitle } from '@/components/ui/SectionTitle';
import SemesterTag, { SemesterType } from '@/components/ui/SemesterTag';
import { getAuditColor, getAuditTag } from '@/utils/auditTag';
import { getCourseLook, getLiftGradient, preferredSlot } from '@/utils/courseColors';
import { formatDescription } from '@/utils/courseDescription';
import { distributionAreasInverse } from '@/utils/distributionAreas';
import { getDistributionColors } from '@/utils/distributionColors';
import { pickGradingTermIndex } from '@/utils/gradingFallback';
import { getPdfColor, getPdfTag } from '@/utils/pdfTag';
import { getRatingBackground } from '@/utils/ratingColors';

interface InfoComponentPopOverProps {
	value: string;
	children: ReactNode;
	// Explicit course identity, preferred over parsing `value` (which may be a
	// display string listing every crosslisting, e.g. "COM 476 / LAS 376").
	dept?: string;
	coursenum?: string;
	// Stable registrar course id. When given, the backend looks the course up by
	// it instead of by the `value` text, which can match a different course.
	courseId?: string;
	// Palette slot of the course's color where the caller knows it (the calendar: the slot
	// on that calendar). Without one (the dashboard) the header takes the course's Lift
	// gradient, like the dashboard chips.
	colorSlot?: number;
}

interface CourseSetupItem {
	class_type: string;
	count: number;
	duration?: number;
}

interface GradingItem {
	label: string;
	percent: number;
}

interface TermEntry {
	term_code: string;
	label: string;
	instructors: string[];
	quality_of_course: number | null;
	course_setup: CourseSetupItem[];
	grading: GradingItem[];
}

// A term's name for screen readers: "Spring 2026, Gillat Kol, Pedro Paredes, rating 4.08"
// (the visible tag, names and pill would otherwise run together)
const termName = (term: TermEntry) =>
	[
		term.label,
		term.instructors.join(', '),
		term.quality_of_course != null ? `rating ${term.quality_of_course.toFixed(2)}` : 'no rating',
	]
		.filter(Boolean)
		.join(', ');

interface CourseDetails {
	[key: string]: string | number | boolean | null | undefined | CourseSetupItem[] | TermEntry[];
}

const PANEL_WIDTH = 560;

// The site header: 6px color strip + 52px nav bar (app/layout.tsx); the popover stays below it
const NAV_BOTTOM_PX = 58;

export const InfoComponentPopOver: FC<InfoComponentPopOverProps> = ({
	value,
	children,
	dept: deptProp,
	coursenum: coursenumProp,
	courseId,
	colorSlot,
}) => {
	const dept = deptProp ?? value.split(' ')[0];
	const coursenum = coursenumProp ?? value.split(' ')[1];
	// Header chip in the same colors as the card or chip that opened it: the calendar's
	// per-course palette, or (dashboard) the chip's Lift gradient with white text
	const headerLook: CSSProperties =
		colorSlot === undefined
			? {
					backgroundImage: getLiftGradient(preferredSlot(`${dept} ${coursenum}`)),
					color: 'white',
					boxShadow: '0 0 0 1px rgba(63,63,68,0.05), 0 1px 3px 0 rgba(34,33,81,0.15)',
				}
			: {
					...getCourseLook(colorSlot, { level: 4, angle: 180 }),
					boxShadow: 'inset 0 0 0 1px var(--course-border), 0 1px 3px 0 rgba(34,33,81,0.15)',
				};

	const [showPopover, setShowPopover] = useState(false);
	const [isVisible, setIsVisible] = useState(false);
	const [courseDetails, setCourseDetails] = useState<CourseDetails | null>(null);
	const [fetchError, setFetchError] = useState(false);
	const [showScrollGradient, setShowScrollGradient] = useState(false);
	const [popoverPosition, setPopoverPosition] = useState({ top: 0, left: 0 });
	const [selectedTermIdx, setSelectedTermIdx] = useState(0);

	// Per-term data (move up so it's available for useEffect)
	const terms: TermEntry[] = useMemo(
		() => (Array.isArray(courseDetails?.['terms']) ? (courseDetails['terms'] as TermEntry[]) : []),
		[courseDetails]
	);

	// Once terms load, default to the first (newest) term with student feedback,
	// independent of backend ordering. Only runs once per course open — later
	// manual selections via the dropdown are left alone.
	const didAutoSelectTerm = useRef(false);
	useEffect(() => {
		if (didAutoSelectTerm.current || !terms.length) {
			return;
		}
		didAutoSelectTerm.current = true;
		const idx = terms.findIndex(
			(term) => term.quality_of_course !== null && term.quality_of_course !== 0
		);
		setSelectedTermIdx(idx === -1 ? 0 : idx);
	}, [terms]);
	const [showTermDropdown, setShowTermDropdown] = useState(false);
	// The term row's toggle, where focus goes when Escape closes the list or a term is chosen
	const termToggleRef = useRef<HTMLDivElement>(null);
	const termListId = useId();

	const instanceId = useRef(Math.random());
	const triggerRef = useRef<HTMLDivElement | null>(null);
	const panelRef = useRef<HTMLDivElement | null>(null);
	// The focusable control inside the trigger (a button), which carries aria-expanded
	const triggerControl = () =>
		triggerRef.current?.querySelector<HTMLElement>('button, [href], [tabindex="0"]') ?? null;
	const popoverScrollRef = useRef<HTMLDivElement>(null);

	const distShort = String(courseDetails?.['Distribution Area'] ?? '')
		.trim()
		.toUpperCase();
	const distColor = getDistributionColors(distShort);
	const distTitle = distributionAreasInverse[distShort];
	const gradingBasis = String(courseDetails?.['Grading Basis'] ?? '');
	const pdfTag = getPdfTag(gradingBasis);
	const pdfColor = getPdfColor(pdfTag);
	const pdfTitle = pdfTag === 'PDF' ? 'PDF Available' : 'PDF Unavailable';
	const auditTag = getAuditTag(gradingBasis);
	const auditColor = getAuditColor(auditTag);
	const auditTitle = auditTag === 'A' ? 'Audit Available' : 'Audit Unavailable';

	// ...existing code...
	const selectedTerm: TermEntry | undefined = terms[selectedTermIdx];

	const courseSetup: CourseSetupItem[] = selectedTerm?.course_setup ?? [];

	// Description is course-level; grading breakdown is per-term.
	const selectedDescription = courseDetails?.['Description'];
	// If the selected term has no grading rows, show the nearest term that does and say so.
	const gradingTerm: TermEntry | undefined = terms[pickGradingTermIndex(terms, selectedTermIdx)];
	const selectedGrading: GradingItem[] = gradingTerm?.grading ?? [];
	const gradingFromOtherTerm =
		gradingTerm && gradingTerm !== selectedTerm ? gradingTerm.label : null;

	// Per-term student feedback (stars)
	const selectedQuality = selectedTerm?.quality_of_course ?? null;
	const selectedTermCode = selectedTerm?.term_code;

	// Display the selected semester as the tag
	let termTagSeason: SemesterType | undefined;
	let termYear: number | undefined;
	if (selectedTerm && selectedTerm.label) {
		const [season, yearStr] = selectedTerm.label.split(' ');
		if (season === SemesterType.Fall) {
			termTagSeason = SemesterType.Fall;
		} else if (season === SemesterType.Spring) {
			termTagSeason = SemesterType.Spring;
		} else {
			termTagSeason = undefined;
		}
		termYear = yearStr ? parseInt(yearStr, 10) : undefined;
	} else {
		termTagSeason = undefined;
		termYear = undefined;
	}

	const links = useMemo(() => {
		const registrarValue = courseDetails?.Registrar;
		if (typeof registrarValue !== 'string' || !registrarValue) {
			return { registrar: null, princeton: null };
		}

		try {
			const params = new URL(registrarValue).searchParams;
			const term = params.get('term') ?? '';
			const courseId = params.get('courseid') ?? '';

			return {
				registrar: registrarValue,
				princeton:
					term && courseId ? `https://www.princetoncourses.com/course/${term}${courseId}` : null,
			};
		} catch {
			return { registrar: registrarValue, princeton: null };
		}
	}, [courseDetails]);

	const checkScrollGradient = () => {
		const el = popoverScrollRef.current;
		if (!el) {
			return;
		}
		setShowScrollGradient(
			el.scrollHeight > el.clientHeight && el.scrollTop + el.clientHeight < el.scrollHeight - 2
		);
	};

	const updatePopoverPosition = () => {
		if (!triggerRef.current) {
			return;
		}

		const rect = triggerRef.current.getBoundingClientRect();
		const containerRect = (
			triggerRef.current.closest('li') ?? triggerRef.current
		).getBoundingClientRect();
		const viewportPadding = 20;
		const gap = 8;
		const estimatedWidth = Math.min(PANEL_WIDTH, window.innerWidth - viewportPadding * 2);
		const estimatedHeight = 560;

		let left = containerRect.right + gap;
		if (left + estimatedWidth > window.innerWidth - viewportPadding) {
			left = Math.max(viewportPadding, containerRect.left - estimatedWidth - gap);
		}

		const idealTop = rect.top + rect.height / 2 - estimatedHeight / 2;
		// Never over the site header: at least a gap below the nav (its max height then shrinks)
		const minTop = NAV_BOTTOM_PX + gap;
		const top = Math.max(
			minTop,
			Math.min(idealTop, window.innerHeight - viewportPadding - estimatedHeight)
		);

		setPopoverPosition({ top, left });
	};

	const togglePopover = (e: React.MouseEvent) => {
		e.stopPropagation();
		if (showPopover) {
			setIsVisible(false);
			setTimeout(() => setShowPopover(false), 150);
		} else {
			updatePopoverPosition();
			setShowPopover(true);
			setFetchError(false);
			requestAnimationFrame(() => setIsVisible(true));
			window.dispatchEvent(new CustomEvent('popover-open', { detail: instanceId.current }));
		}
	};

	useEffect(() => {
		setCourseDetails(null);
		setFetchError(false);
		setShowScrollGradient(false);
		setSelectedTermIdx(0);
		didAutoSelectTerm.current = false;
		setShowTermDropdown(false);
	}, [value, courseId]);

	useEffect(() => {
		if (!courseDetails) {
			return;
		}
		requestAnimationFrame(checkScrollGradient);
	}, [courseDetails]);

	useEffect(() => {
		if (!showPopover || !value || courseDetails || fetchError) {
			return;
		}

		const controller = new AbortController();

		const fetchCourseDetails = async () => {
			try {
				const params = new URLSearchParams({ crosslistings: value });
				if (courseId) {
					params.append('course_id', courseId);
				}
				const response = await fetch(`/api/hoagie/course/details?${params}`, {
					signal: controller.signal,
				});

				if (!response.ok) {
					throw new Error(`HTTP error: ${response.status}`);
				}

				const data = (await response.json()) as CourseDetails;
				setCourseDetails(data);
			} catch (error) {
				if (controller.signal.aborted) {
					return;
				}

				console.error('Error fetching course details:', error);
				setFetchError(true);
			}
		};

		void fetchCourseDetails();

		return () => {
			controller.abort();
		};
	}, [courseDetails, courseId, fetchError, showPopover, value]);

	useEffect(() => {
		const onOtherPopoverOpen = (e: Event) => {
			if ((e as CustomEvent).detail !== instanceId.current) {
				setIsVisible(false);
				setTimeout(() => setShowPopover(false), 150);
			}
		};
		window.addEventListener('popover-open', onOtherPopoverOpen);
		return () => window.removeEventListener('popover-open', onOtherPopoverOpen);
	}, []);

	useEffect(() => {
		if (!showPopover) {
			return;
		}

		const closePopover = () => {
			setIsVisible(false);
			setTimeout(() => {
				setShowPopover(false);
				// Back to the control that opened it (the wrapper only if it holds none)
				(triggerControl() ?? triggerRef.current)?.focus();
			}, 150);
		};
		const onWindowChange = () => updatePopoverPosition();
		const onOutsideClick = () => closePopover();
		const onKeyDown = (e: KeyboardEvent) => {
			// An Escape already handled inside (it closed the term list) leaves the popover open
			if (e.key === 'Escape' && !e.defaultPrevented) {
				closePopover();
			}
		};
		window.addEventListener('resize', onWindowChange);
		window.addEventListener('scroll', onWindowChange, true);
		window.addEventListener('click', onOutsideClick);
		window.addEventListener('keydown', onKeyDown);

		return () => {
			window.removeEventListener('resize', onWindowChange);
			window.removeEventListener('scroll', onWindowChange, true);
			window.removeEventListener('click', onOutsideClick);
			window.removeEventListener('keydown', onKeyDown);
		};
	}, [showPopover]);

	// The trigger says whether the details are open; once open, focus moves into them (Esc and
	// a click outside close them and return focus to the trigger)
	useEffect(() => {
		const control = triggerControl();
		control?.setAttribute('aria-haspopup', 'dialog');
		control?.setAttribute('aria-expanded', String(showPopover));
		if (showPopover) {
			requestAnimationFrame(() => panelRef.current?.focus({ preventScroll: true }));
		}
	}, [showPopover]);

	const popoverContent = showPopover ? (
		<div
			ref={panelRef}
			role='dialog'
			aria-label={`Details for ${value}`}
			tabIndex={-1}
			onClick={(e) => e.stopPropagation()}
			style={{
				outline: 'none',
				position: 'fixed',
				top: `${popoverPosition.top}px`,
				left: `${popoverPosition.left}px`,
				zIndex: 60,
				width: `min(${PANEL_WIDTH}px, calc(100vw - 24px))`,
				maxHeight: `min(calc(100vh - ${popoverPosition.top}px - 20px), 70vh)`,
				overflow: 'hidden',
				backgroundColor: '#fff',
				borderRadius: '8px',
				boxShadow: '10px 10px 20px rgba(0, 0, 0, 0.4)',
				opacity: isVisible ? 1 : 0,
				transform: isVisible ? 'scale(1)' : 'scale(0.96)',
				transformOrigin: 'left center',
				transition: 'opacity 0.15s ease, transform 0.15s ease',
			}}
		>
			<div
				ref={popoverScrollRef}
				onScroll={checkScrollGradient}
				style={{
					display: 'flex',
					flexDirection: 'column',
					overflowY: 'auto',
					maxHeight: `min(calc(100vh - ${popoverPosition.top}px - 20px), 70vh)`,
					minHeight: courseDetails ? 0 : `min(calc(100vh - ${popoverPosition.top}px - 20px), 70vh)`,
					padding: '22px',
					transition: 'min-height 0.3s ease',
				}}
			>
				{courseDetails ? (
					<div style={{ display: 'flex', flexDirection: 'column', width: '100%', gap: '10px' }}>
						{/* Header */}
						<div
							style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}
						>
							{/* Left: chip, then tags, then title */}
							<div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
								<div
									style={{
										...headerLook,
										padding: '6px 16px',
										borderRadius: '6px',
										fontWeight: 600,
										fontSize: '1.1rem',
										width: 'fit-content',
									}}
								>
									{value}
								</div>
								<div style={{ display: 'flex', gap: '6px' }}>
									{distShort && (
										<Tooltip title={distTitle} variant='soft'>
											<div
												style={{
													backgroundColor: distColor,
													color: 'white',
													padding: '2px 10px',
													borderRadius: '8px',
													fontWeight: '600',
													fontSize: '0.8rem',
													display: 'flex',
													alignItems: 'center',
												}}
											>
												{distShort}
											</div>
										</Tooltip>
									)}
									{pdfTag && (
										<Tooltip title={pdfTitle} variant='soft'>
											<div
												style={{
													backgroundColor: pdfColor,
													color: 'white',
													padding: '2px 10px',
													borderRadius: '8px',
													fontWeight: '600',
													fontSize: '0.8rem',
													display: 'flex',
													alignItems: 'center',
												}}
											>
												{pdfTag}
											</div>
										</Tooltip>
									)}
									{auditTag && (
										<Tooltip title={auditTitle} variant='soft'>
											<div
												style={{
													backgroundColor: auditColor,
													color: 'white',
													padding: '2px 10px',
													borderRadius: '8px',
													fontWeight: '600',
													fontSize: '0.8rem',
													display: 'flex',
													alignItems: 'center',
												}}
											>
												{auditTag}
											</div>
										</Tooltip>
									)}
								</div>
								{courseDetails['Title'] && (
									<h3 style={{ margin: 0, fontSize: '1.0rem', fontWeight: 600 }}>
										{String(courseDetails['Title'])}
									</h3>
								)}
							</div>
							{/* Right: external links */}
							<div style={{ display: 'flex', alignItems: 'stretch', gap: '8px', flexShrink: 0 }}>
								{links.princeton && (
									<ExternalLink href={links.princeton}>
										Princeton
										<br />
										Courses
									</ExternalLink>
								)}
								{links.registrar && (
									<ExternalLink href={links.registrar}>
										Official
										<br />
										Registrar
									</ExternalLink>
								)}
							</div>
						</div>

						{/* Term row + dropdown */}
						{selectedTerm && (
							<div
								style={{ borderRadius: '6px', border: '1px solid #e5e7eb', overflow: 'hidden' }}
								// Escape closes only the open term list, not the whole popover
								onKeyDown={(e) => {
									if (e.key === 'Escape' && showTermDropdown) {
										e.preventDefault();
										setShowTermDropdown(false);
										termToggleRef.current?.focus();
									}
								}}
							>
								{/* Header row — click to toggle dropdown */}
								<div
									ref={termToggleRef}
									role='button'
									tabIndex={0}
									aria-label={`Term: ${termName(selectedTerm)}`}
									aria-haspopup={terms.length > 1 ? 'listbox' : undefined}
									aria-expanded={terms.length > 1 ? showTermDropdown : undefined}
									aria-controls={terms.length > 1 ? termListId : undefined}
									onClick={(e) => {
										e.stopPropagation();
										setShowTermDropdown((prev) => !prev);
									}}
									onKeyDown={(e) => {
										if (e.key === 'Enter' || e.key === ' ') {
											setShowTermDropdown((prev) => !prev);
										}
									}}
									style={{
										display: 'flex',
										alignItems: 'center',
										gap: '10px',
										padding: '6px 8px',
										backgroundColor: '#fafafa',
										cursor: 'pointer',
										userSelect: 'none',
									}}
								>
									{termTagSeason && (
										<SemesterTag semester={termTagSeason} year={termYear || undefined} />
									)}
									<span
										style={{
											flex: 1,
											fontSize: '0.82rem',
											color: '#555',
											overflow: 'hidden',
											textOverflow: 'ellipsis',
											whiteSpace: 'nowrap',
										}}
									>
										{selectedTerm.instructors.join(', ')}
									</span>
									{selectedTerm.quality_of_course != null ? (
										<div
											style={{
												background: getRatingBackground(selectedTerm.quality_of_course),
												color: 'white',
												padding: '2px 8px',
												borderRadius: '4px',
												fontWeight: 700,
												fontSize: '0.82rem',
												flexShrink: 0,
											}}
										>
											{selectedTerm.quality_of_course.toFixed(2)}
										</div>
									) : (
										<div
											style={{
												backgroundColor: '#d1d5db',
												color: '#374151',
												padding: '2px 8px',
												borderRadius: '4px',
												fontWeight: 700,
												fontSize: '0.82rem',
												flexShrink: 0,
											}}
										>
											N/A
										</div>
									)}
									<div style={{ flexShrink: 0, color: '#9ca3af', display: 'flex' }}>
										{showTermDropdown ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
									</div>
								</div>

								{/* Dropdown list */}
								{showTermDropdown && terms.length > 1 && (
									<div
										id={termListId}
										role='listbox'
										aria-label='Terms'
										style={{
											maxHeight: '220px',
											overflowY: 'auto',
											borderTop: '1px solid #e5e7eb',
										}}
									>
										{terms.map((term, i) => (
											<div
												key={term.term_code}
												role='option'
												aria-selected={i === selectedTermIdx}
												aria-label={termName(term)}
												tabIndex={0}
												// The list closes on a choice: focus goes back to the toggle, not to the page
												onClick={(e) => {
													e.stopPropagation();
													e.preventDefault();
													setSelectedTermIdx(i);
													setShowTermDropdown(false);
													termToggleRef.current?.focus();
												}}
												onKeyDown={(e) => {
													if (e.key === 'Enter' || e.key === ' ') {
														e.preventDefault();
														setSelectedTermIdx(i);
														setShowTermDropdown(false);
														termToggleRef.current?.focus();
													}
												}}
												style={{
													display: 'flex',
													alignItems: 'center',
													gap: '10px',
													padding: '7px 10px',
													cursor: 'pointer',
													backgroundColor: i === selectedTermIdx ? '#e8f0fe' : 'white',
													borderBottom: i < terms.length - 1 ? '1px solid #f3f4f6' : 'none',
												}}
											>
												<span
													style={{
														fontWeight: i === selectedTermIdx ? 700 : 600,
														fontSize: '0.82rem',
														color: i === selectedTermIdx ? '#1d4ed8' : '#374151',
														minWidth: '88px',
														flexShrink: 0,
													}}
												>
													{term.label}
												</span>
												<span
													style={{
														flex: 1,
														fontSize: '0.8rem',
														color: '#6b7280',
														overflow: 'hidden',
														textOverflow: 'ellipsis',
														whiteSpace: 'nowrap',
													}}
												>
													{term.instructors.join(', ')}
												</span>
												{term.quality_of_course != null ? (
													<div
														style={{
															background: getRatingBackground(term.quality_of_course),
															color: 'white',
															padding: '1px 7px',
															borderRadius: '4px',
															fontWeight: 700,
															fontSize: '0.78rem',
															flexShrink: 0,
														}}
													>
														{term.quality_of_course.toFixed(2)}
													</div>
												) : (
													<div
														style={{
															backgroundColor: '#d1d5db',
															color: '#374151',
															padding: '1px 7px',
															borderRadius: '4px',
															fontWeight: 700,
															fontSize: '0.78rem',
															flexShrink: 0,
														}}
													>
														N/A
													</div>
												)}
											</div>
										))}
									</div>
								)}
							</div>
						)}

						{/* Instructors + Course Setup side by side */}
						<div style={{ display: 'flex', gap: '16px' }}>
							<div style={{ flex: 1 }}>
								<SectionTitle label='Instructors' iconSrc='/icons/instructors.svg' />
								<CourseDetailSection>
									<div
										style={{
											fontSize: '0.85rem',
											fontWeight: 600,
											display: 'flex',
											flexDirection: 'column',
										}}
									>
										{selectedTerm && selectedTerm.instructors.length > 0 ? (
											selectedTerm.instructors.map((name, index, arr) => (
												<div
													key={index}
													style={{
														paddingBottom: index !== arr.length - 1 ? '5px' : '0px',
														marginBottom: index !== arr.length - 1 ? '5px' : '0px',
														borderBottom: index !== arr.length - 1 ? '1px solid #ccc' : 'none',
													}}
												>
													{name}
												</div>
											))
										) : (
											<div>No instructor listed</div>
										)}
									</div>
								</CourseDetailSection>
							</div>
							<div style={{ flex: 1 }}>
								<SectionTitle label='Course Setup' iconSrc='/icons/course-setup.svg' />
								<CourseDetailSection>
									<CourseSetup courseSetup={courseSetup} />
								</CourseDetailSection>
							</div>
						</div>

						{/* Description */}
						<div>
							<SectionTitle label='Description' iconSrc='/icons/description.svg' />
							<CourseDetailSection>
								<div style={{ fontSize: '0.85rem', lineHeight: 1.4 }}>
									{formatDescription(String(selectedDescription ?? ''))}
								</div>
							</CourseDetailSection>
						</div>

						{/* Grading */}
						<div>
							<SectionTitle label='Grading' iconSrc='/icons/description.svg' />
							<CourseDetailSection>
								{gradingFromOtherTerm && (
									// #4b5563: 6.9:1 on the section grey #f5f5f5 (#6b7280 was 4.43:1)
									<div style={{ fontSize: '0.75rem', color: '#4b5563', marginBottom: '6px' }}>
										Grading from {gradingFromOtherTerm}
										{selectedTerm?.label ? ` (none listed for ${selectedTerm.label})` : ''}
									</div>
								)}
								<GradingBreakdown
									grading={selectedGrading}
									emptyMessage='No grading information for this course.'
								/>
							</CourseDetailSection>
						</div>

						{/* Student Feedback */}
						<div>
							<div
								style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
							>
								<SectionTitle label='Student Feedback' iconSrc='/icons/feedback.svg' />
								{selectedQuality !== null && selectedQuality > 0 ? (
									<div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
										{/* #6b6b6b: 5.3:1 on white (#8b8b8b and #999 were below 4.5:1) */}
										<span style={{ fontSize: '0.75rem', color: '#6b6b6b', fontWeight: 600 }}>
											{selectedQuality.toFixed(2)}
										</span>
										<Rating value={selectedQuality} precision={0.1} readOnly size='small' />
									</div>
								) : (
									<span style={{ fontSize: '0.75rem', color: '#6b6b6b' }}>
										No rating for this term
									</span>
								)}
							</div>
							<div
								style={{
									backgroundColor: '#F5F5F5',
									borderRadius: '6px',
									border: '1px solid rgba(205, 215, 225, 1)',
									padding: '12px',
								}}
							>
								<ReviewMenu
									dept={dept}
									coursenum={coursenum}
									course_id={courseId}
									term_code={selectedTermCode}
								/>
							</div>
						</div>
					</div>
				) : (
					<div
						style={{
							flex: 1,
							display: 'flex',
							justifyContent: 'center',
							alignItems: 'center',
						}}
					>
						{fetchError ? (
							<div style={{ fontSize: '0.85rem', color: '#6b6b6b', textAlign: 'center' }}>
								Could not load course details. Close this and try again.
							</div>
						) : (
							<CircularProgress
								size={30}
								sx={{ color: '#9e9e9e' }}
								aria-label='Loading course details'
							/>
						)}
					</div>
				)}
			</div>
			<div
				style={{
					position: 'absolute',
					bottom: 0,
					left: 0,
					right: 0,
					height: '40px',
					background: 'linear-gradient(to bottom, transparent, rgba(200, 200, 200, 0.6))',
					pointerEvents: 'none',
					borderRadius: '0 0 8px 8px',
					opacity: showScrollGradient ? 1 : 0,
					transition: 'opacity 0.2s ease',
				}}
			/>
		</div>
	) : null;

	return (
		<>
			<div ref={triggerRef} tabIndex={-1} onClick={togglePopover}>
				{children}
			</div>
			{popoverContent && createPortal(popoverContent, document.body)}
		</>
	);
};
