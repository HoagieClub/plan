import { Fragment, useCallback, useEffect, useRef, useState, type FC } from 'react';

import AddCircleOutlineOutlinedIcon from '@mui/icons-material/AddCircleOutlineOutlined';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import HighlightOffIcon from '@mui/icons-material/HighlightOff';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import { Button as JoyButton } from '@mui/joy';
import Accordion from '@mui/material/Accordion';
import AccordionDetails from '@mui/material/AccordionDetails';
import AccordionSummary from '@mui/material/AccordionSummary';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Typography from '@mui/material/Typography';

import styles from '@/components/InfoComponent/InfoComponent.module.css';
import { LoadingComponent } from '@/components/LoadingComponent';
import { Modal } from '@/components/Modal';
import { cn } from '@/lib/utils';
import useSearchStore from '@/store/searchSlice';
import useUserSlice from '@/store/userSlice';
import type { Course } from '@/types';

// Element ids from requirement names ("Writing Seminar" has a space, which an IDREF can't hold)
const idSlug = (text: string) => text.replace(/[^A-Za-z0-9_-]+/g, '-');

// Unmet requirement counters and icons: 6.5:1 on white (plain red was 4.0:1)
const UNMET_RED = '#b91c1c';

interface RequirementExplanation {
	req_id: string;
	explanation: string;
	completed_by_semester: number;
	dist_req: string[];
	sorted_dept_list: string[];
	sorted_course_list: Course[];
	sorted_dept_sample_list: Course[];
	marked_satisfied: boolean;
	// A group heading's list stopped at the server's cap
	truncated?: boolean;
}

interface Dictionary {
	// TODO: Address this typing eventually.

	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	[key: string]: any;
}

interface DropdownProps {
	academicPlan: Dictionary;
}

interface SatisfactionStatusProps {
	satisfied: string;
	manuallySatisfied: string;
	count: number;
	minNeeded: number;
	maxCounted: number;
	isRestrictions: boolean;
}

const semesterMap = {
	1: 'Freshman fall',
	2: 'Freshman spring',
	3: 'Sophomore fall',
	4: 'Sophomore spring',
	5: 'Junior fall',
	6: 'Junior spring',
	7: 'Senior fall',
	8: 'Senior spring',
};

// Satisfaction status icon with styling
const SatisfactionStatus: FC<SatisfactionStatusProps> = ({
	satisfied,
	manuallySatisfied,
	count,
	minNeeded,
	maxCounted,
	isRestrictions,
}) => {
	if (manuallySatisfied) {
		return (
			<CheckCircleOutlineIcon
				titleAccess='satisfied'
				style={{ color: '#9ca3af', marginLeft: '0.2em', marginTop: '0.1em', fontSize: '1.3em' }}
			/>
		);
	}
	if (isRestrictions) {
		return <InfoOutlinedIcon style={{ color: 'blue', marginLeft: '0.2em', fontSize: '1.3em' }} />;
	}
	if (maxCounted > 1) {
		return (
			<>
				{satisfied === 'True' ? (
					<div style={{ display: 'flex', alignItems: 'center' }}>
						<span style={{ fontWeight: 450, color: 'green' }}>{Math.floor(count / minNeeded)}</span>
						<AddCircleOutlineOutlinedIcon
							style={{ color: 'green', marginLeft: '0.2em', fontSize: '1.3em' }}
						/>
					</div>
				) : (
					<div style={{ display: 'flex', alignItems: 'center' }}>
						<span style={{ fontWeight: 450, color: UNMET_RED, marginLeft: '0.2em' }}>
							{count}/{minNeeded}
						</span>
						<HighlightOffIcon
							titleAccess='not satisfied'
							style={{ color: UNMET_RED, marginLeft: '0.2em', fontSize: '1.3em' }}
						/>
					</div>
				)}
			</>
		);
	}
	return (
		<>
			{satisfied === 'True' ? (
				<CheckCircleOutlineIcon
					titleAccess='satisfied'
					style={{ color: 'green', marginLeft: '0.2em', marginTop: '0.1em', fontSize: '1.3em' }}
				/>
			) : (
				<div style={{ display: 'flex', alignItems: 'center' }}>
					<span style={{ fontWeight: 450, color: UNMET_RED, marginLeft: '0.2em' }}>
						{count}/{minNeeded}
					</span>
					<HighlightOffIcon
						titleAccess='not satisfied'
						style={{ color: UNMET_RED, marginLeft: '0.2em', fontSize: '1.3em' }}
					/>
				</div>
			)}
		</>
	);
};

// Dropdown component with refined styling
const Dropdown: FC<DropdownProps> = ({ academicPlan }) => {
	// Subscribe to user slice to access the same updateRequirements hook everywhere
	// This allows us to re-render TabbedMenu without reloading the entire page
	const { updateRequirements } = useUserSlice((state) => ({
		updateRequirements: state.updateRequirements,
	}));

	const [showPopup, setShowPopup] = useState<boolean>(false);
	const [markedSatisfied, setMarkedSatisfied] = useState<boolean>(false);
	const [explanation, setExplanation] = useState<RequirementExplanation | null>(null);
	// The name of the requirement whose details are open (for its Search Courses list's chip)
	const [explanationName, setExplanationName] = useState('');
	const [explanationError, setExplanationError] = useState<string | null>(null);
	const [isLoading, setIsLoading] = useState<boolean>(false);
	// Counts popup requests so a slow response for a popup that was since closed is ignored.
	const explanationRequest = useRef(0);
	const [expanded, setExpanded] = useState(new Set());

	const handleChange = (event, key) => {
		if (event.type === 'keydown' && (event.key === 'Enter' || event.keyCode === 13)) {
			event.preventDefault(); // Prevent the default action
			return; // Exit without toggling the state
		}

		setExpanded((prev) => {
			const newExpanded = new Set(prev);
			if (newExpanded.has(key)) {
				newExpanded.delete(key);
			} else {
				newExpanded.add(key);
			}
			return newExpanded;
		});
	};

	const handleExplanationClick = (event, reqId, name: string) => {
		const requestId = ++explanationRequest.current;
		setExplanationName(name);
		setIsLoading(true);
		setExplanation(null);
		setExplanationError(null);
		const params = new URLSearchParams({ reqId });
		fetch(`/api/hoagie/requirement_info?${params}`)
			.then((response) => {
				if (!response.ok) {
					throw new Error(`HTTP error! status: ${response.status}`);
				}
				return response.json();
			})
			.then((academicPlan) => {
				if (requestId !== explanationRequest.current) {
					return;
				}
				setExplanation(academicPlan);
				if (academicPlan) {
					setMarkedSatisfied(academicPlan.marked_satisfied);
				}
			})
			.catch((error) => {
				console.error(error);
				if (requestId === explanationRequest.current) {
					setExplanationError('Could not load this requirement. Please close this and try again.');
				}
			})
			.finally(() => {
				if (requestId === explanationRequest.current) {
					setIsLoading(false);
				}
			});
		event.stopPropagation();
		setShowPopup(true);
	};

	const handleCancel = useCallback(() => {
		explanationRequest.current += 1;
		setExplanation(null);
		setExplanationError(null);
		setIsLoading(false);
		setMarkedSatisfied(false);
		setShowPopup(false);
	}, [setExplanation, setShowPopup]); // Dependencies

	const handleSearch = useCallback(() => {
		let searchResults = [];

		if (explanation && explanation.sorted_course_list) {
			searchResults = [...searchResults, ...explanation.sorted_course_list];
		}
		if (explanation && explanation.sorted_dept_sample_list) {
			searchResults = [...searchResults, ...explanation.sorted_dept_sample_list];
		}

		searchResults.sort((course1, course2) => {
			if (course1.crosslistings < course2.crosslistings) {
				return -1;
			}
			if (course1.crosslistings > course2.crosslistings) {
				return 1;
			}
			return 0;
		});

		// Shown under a chip with the requirement's name; the search panel applies its filters
		useSearchStore.getState().setRequirementSearch({
			name: explanationName,
			courses: searchResults,
			truncated: Boolean(explanation?.truncated),
		});
		handleCancel();
	}, [explanation, explanationName, handleCancel]);

	const handleMarkSatisfied = () => {
		if (explanation === null) {
			return;
		}
		fetch(`/api/hoagie/mark_satisfied`, {
			method: 'POST',
			body: JSON.stringify({
				reqId: explanation ? explanation.req_id : null,
				markedSatisfied: 'true',
			}),
		})
			.then((response) => response.json())
			.then(() => {
				setMarkedSatisfied(true);
				void updateRequirements();
			})
			.catch((error) => {
				console.error(error);
			});
	};

	const handleUnmarkSatisfied = () => {
		if (explanation === null) {
			return;
		}
		fetch(`/api/hoagie/mark_satisfied`, {
			method: 'POST',
			body: JSON.stringify({
				reqId: explanation ? explanation.req_id : null,
				markedSatisfied: 'false',
			}),
		})
			.then((response) => response.json())
			.then(() => {
				setMarkedSatisfied(false);
				void updateRequirements();
			})
			.catch((error) => {
				console.error(error);
			});
	};

	useEffect(() => {
		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.key === 'Enter') {
				// Enter on a button (Close, Mark Satisfied) is that button's; and with no course
				// list yet (loading, error, none) there is nothing to search for
				const hasCourses =
					(explanation?.sorted_course_list?.length ?? 0) +
						(explanation?.sorted_dept_sample_list?.length ?? 0) >
					0;
				if (event.target instanceof HTMLButtonElement || !hasCourses) {
					return;
				}
				event.preventDefault();
				event.stopPropagation();
				handleSearch();
			} else if (event.key === 'Escape') {
				event.preventDefault();
				event.stopPropagation();
				handleCancel();
			}
		};

		if (showPopup) {
			document.addEventListener('keydown', handleKeyDown);
		}

		// Remove event listener if showPopup is false, or on unmount.
		return () => {
			document.removeEventListener('keydown', handleKeyDown);
		};
	}, [showPopup, handleCancel, handleSearch, explanation]);

	// True when the requirement has nothing to show: no explanation, deadline, areas or courses.
	const explanationIsEmpty =
		explanation !== null &&
		!explanation.explanation &&
		explanation.completed_by_semester === 8 &&
		!explanation.dist_req?.[0] &&
		!explanation.sorted_dept_list?.[0] &&
		!explanation.sorted_course_list?.[0] &&
		!explanation.sorted_dept_sample_list?.[0];

	// Shown in the popup instead of the requirement details: loading, failed, or nothing to show.
	let popupPlaceholder = (
		<div className='flex flex-col items-center justify-center gap-3 py-6'>
			<CircularProgress size={35} sx={{ color: '#9e9e9e' }} />
			<div className='text-sm text-gray-500'>Loading requirement...</div>
		</div>
	);
	if (explanationError) {
		popupPlaceholder = (
			<div className='rounded-lg border border-red-300 bg-red-50 p-6 text-center text-sm text-red-700'>
				{explanationError}
			</div>
		);
	} else if (explanationIsEmpty) {
		popupPlaceholder = (
			<div className={styles.section}>
				No explanation or course list is available for this requirement yet.
			</div>
		);
	}

	const modalContent = showPopup ? (
		// Named for the requirement ("Distribution Requirements details"); the dialog shows no title
		<Modal label={explanationName ? `${explanationName} details` : 'Requirement details'}>
			<div
				style={{
					overflowWrap: 'break-word',
					flexWrap: 'wrap',
					overflowY: 'auto',
					maxHeight: '75vh',
				}}
			>
				<div className={styles.detailRow}>
					{explanation && !explanationIsEmpty ? (
						<>
							{/* Explanation section */}
							{explanation.explanation ? (
								<div className={styles.section}>
									<strong className={styles.strong}>Explanation: </strong>
									<span dangerouslySetInnerHTML={{ __html: explanation.explanation }} />
								</div>
							) : (
								<div className={styles.section}>
									<strong className={styles.strong}>Explanation: </strong>
									No explanation available
								</div>
							)}
							{/* Completed by semester section */}
							{explanation.completed_by_semester !== 8 && (
								<div className={styles.section}>
									<strong className={styles.strong}>Complete by: </strong>
									{semesterMap[explanation.completed_by_semester]}
								</div>
							)}
							{/* Distribution areas section */}
							{explanation.dist_req[0] && (
								<div className={styles.section}>
									<strong className={styles.strong}>
										{explanation.dist_req.length > 1 ? 'Distribution areas' : 'Distribution area'}
										:{' '}
									</strong>
									{explanation.dist_req
										.map((area) => `${area}, `)
										.join('')
										.slice(0, -2)}
								</div>
							)}
							{/* List of courses */}
							{!explanation.dist_req[0] &&
								(explanation.sorted_course_list[0] || explanation.sorted_dept_list[0] ? (
									<div className={styles.section}>
										<strong className={styles.strong}>Course list: </strong>
										{explanation.sorted_dept_list[0]
											? explanation.sorted_dept_list
													.map((department) => `${department} (any), `)
													.join('')
													.slice(0, -2)
											: null}
										{explanation.sorted_dept_list[0] && explanation.sorted_course_list[0]
											? ', '
											: null}
										{explanation.sorted_course_list[0]
											? explanation.sorted_course_list
													.slice(0, 20)
													.map((course, i) => {
														const separator =
															i === 19 && explanation.sorted_course_list.length > 20 ? '...' : ', ';
														return `${course.crosslistings}${separator}`;
													})
													.join('')
													.slice(0, explanation.sorted_course_list.length > 20 ? undefined : -2)
											: null}
									</div>
								) : null)}
						</>
					) : (
						popupPlaceholder
					)}
				</div>
			</div>
			<footer className='mt-auto text-right'>
				{explanation &&
					((explanation.sorted_course_list && explanation.sorted_course_list.length > 0) ||
						(explanation.sorted_dept_sample_list &&
							explanation.sorted_dept_sample_list.length > 0)) && (
						<JoyButton variant='soft' color='primary' onClick={handleSearch} size='md'>
							Search Courses
						</JoyButton>
					)}
				{explanation &&
					!isLoading &&
					(markedSatisfied ? (
						<JoyButton
							variant='soft'
							color='warning'
							onClick={handleUnmarkSatisfied}
							sx={{ ml: 2 }}
							size='md'
						>
							Unmark Satisfied
						</JoyButton>
					) : (
						<JoyButton
							variant='soft'
							color='success'
							onClick={handleMarkSatisfied}
							sx={{ ml: 2 }}
							size='md'
						>
							Mark Satisfied
						</JoyButton>
					))}
				<JoyButton variant='soft' color='neutral' onClick={handleCancel} sx={{ ml: 2 }} size='md'>
					Close
				</JoyButton>
			</footer>
		</Modal>
	) : null;

	const handleClick = (crosslistings, reqId) => {
		fetch(`/api/hoagie/manually_settle`, {
			method: 'POST',
			body: JSON.stringify({ crosslistings: crosslistings, reqId: reqId }),
		})
			.then((response) => {
				if (!response.ok) {
					throw new Error(`HTTP error! status: ${response.status}`);
				}
				return response.json();
			})
			.then(() => {
				void updateRequirements();
			})
			.catch((error) => {
				console.error('Error during manual settling:', error);
			});
	};

	const renderContent = (academicPlan: Dictionary) => {
		if (!academicPlan || typeof academicPlan !== 'object') {
			return <LoadingComponent />;
		}

		return Object.entries(academicPlan).map(([key, value]) => {
			if (
				key === 'req_id' ||
				key === 'satisfied' ||
				key === 'manually_satisfied' ||
				key === 'count' ||
				key === 'min_needed' ||
				key === 'max_counted'
			) {
				return null;
			}
			const isArray = Array.isArray(value);
			if (isArray) {
				if (key === 'settled') {
					// Render as disabled buttons
					return value[0].map((item, index) => (
						<Button
							key={index}
							variant='contained'
							size='small'
							disabled={!item['manually_settled'].includes(value[1])}
							style={{
								color: '#ffffff',
								opacity: 0.9,
								backgroundColor: '#409853',
								margin: '5px',
							}}
							onClick={() => handleClick(item['crosslistings'], value[1])}
						>
							{item['code']}
						</Button>
					));
				} else if (key === 'unsettled') {
					// Render as warning buttons
					return value[0].map((item, index) => (
						<Button
							key={index}
							variant='contained'
							size='small'
							color='error'
							sx={{
								margin: '5px',
								color: '#ffffff',
								opacity: '0.5',
								background:
									'repeating-linear-gradient(45deg, #d32f2f, #d32f2f 10px, #bf2a2a 10px, #bf2a2a 14px)', // Striped background
							}}
							onClick={() => handleClick(item['crosslistings'], value[1])}
						>
							{item['code']}
						</Button>
					));
				}
			}
			const isObject = typeof value === 'object' && value !== null && !Array.isArray(value);
			const isRestrictions = key === 'Restrictions';
			const satisfactionElement =
				isObject && 'satisfied' in value ? (
					<SatisfactionStatus
						satisfied={value.satisfied}
						manuallySatisfied={value.manually_satisfied}
						count={value.count}
						minNeeded={value.min_needed}
						maxCounted={value.max_counted}
						isRestrictions={isRestrictions}
					/>
				) : null;

			const subItems = isObject ? { ...value, satisfied: undefined } : value;
			let settledEmpty = false;
			let unsettledEmpty = false;

			if (Object.prototype.hasOwnProperty.call(value, 'settled')) {
				if (Array.isArray(value['settled']) && value['settled'].length > 0) {
					settledEmpty = Array.isArray(value['settled'][0]) && value['settled'][0].length === 0;
				}
			}
			if (Object.prototype.hasOwnProperty.call(value, 'unsettled')) {
				if (Array.isArray(value['unsettled']) && value['unsettled'].length > 0) {
					unsettledEmpty =
						Array.isArray(value['unsettled'][0]) && value['unsettled'][0].length === 0;
				}
			}

			const hasItems = settledEmpty && unsettledEmpty;
			const hasNestedItems = isObject && Object.keys(subItems).length > 0;

			// Style adjustments for accordion components
			return (
				<Accordion
					key={key}
					style={{
						margin: 0,
						boxShadow: 'none',
						borderTop: '1px solid #e0e0e0',
					}}
					expanded={expanded.has(key)}
					onChange={(event) => handleChange(event, key)} // TODO: disable propagation in modals
				>
					{/* The Details button sits beside the row's expand button, not inside it (a button
					    in a button is not reachable by screen readers: axe nested-interactive) */}
					<div style={{ display: 'flex', alignItems: 'center', backgroundColor: '#fff' }}>
						{/* The header's name (with its status), read by aria-labelledby; not shown */}
						<span id={`${idSlug(key)}-name`} hidden>
							{key}
						</span>
						<button
							type='button'
							id={`${idSlug(key)}-title`}
							className={cn(styles.Action)}
							style={{ marginLeft: '11px', textAlign: 'left', flex: '1 1 auto', minWidth: 0 }}
							aria-label={`Details for ${key}`}
							title={key}
							onClick={(event) => handleExplanationClick(event, academicPlan[key]['req_id'], key)}
						>
							{/* 0.9rem, the course chips' title size (Item.module.css). Wraps between words, up
							    to two lines, then an ellipsis; a word never breaks inside, even one wider
							    than the line (owner). The title and the button's name have the full name. */}
							<Typography
								component='span'
								style={{
									fontWeight: 500,
									fontSize: '0.9rem',
									display: '-webkit-box',
									WebkitBoxOrient: 'vertical',
									WebkitLineClamp: 2,
									overflow: 'hidden',
									overflowWrap: 'normal',
									wordBreak: 'normal',
								}}
							>
								{/* A word wider than the line ends in "…" instead of being cut off */}
								{key.split(' ').map((word, index) => (
									<Fragment key={index}>
										{index > 0 ? ' ' : null}
										<span
											style={{
												display: 'inline-block',
												maxWidth: '100%',
												overflow: 'hidden',
												textOverflow: 'ellipsis',
												verticalAlign: 'bottom',
											}}
										>
											{word}
										</span>
									</Fragment>
								))}
							</Typography>
						</button>
						<AccordionSummary
							expandIcon={hasNestedItems && !hasItems ? <ExpandMoreIcon /> : null}
							aria-controls={`${idSlug(key)}-content`}
							id={`${idSlug(key)}-header`}
							aria-label={satisfactionElement ? undefined : key}
							aria-labelledby={
								satisfactionElement ? `${idSlug(key)}-name ${idSlug(key)}-status` : undefined
							}
							sx={{ pt: 0, pl: 1, flex: '0 0 auto', width: 'auto', backgroundColor: '#fff' }}
						>
							<div
								id={`${idSlug(key)}-status`}
								style={{ display: 'flex', justifyContent: 'flex-end' }}
							>
								{satisfactionElement}
							</div>
						</AccordionSummary>
					</div>
					{!hasItems && (
						// Nested levels indent 4px a side (MUI's default is 16px), so names deep in
						// the tree keep room to wrap between words
						<AccordionDetails sx={{ backgroundColor: '#fff', px: '4px' }}>
							{hasNestedItems ? renderContent(subItems) : <Typography>{value}</Typography>}
						</AccordionDetails>
					)}
				</Accordion>
			);
		});
	};

	return (
		<>
			{renderContent(academicPlan)}
			{modalContent}
		</>
	);
};

// Recursive dropdown component
interface RecursiveDropdownProps {
	academicPlan: Dictionary;
}

export const RecursiveDropdown: FC<RecursiveDropdownProps> = ({ academicPlan }) => {
	return <Dropdown academicPlan={academicPlan} />;
};
