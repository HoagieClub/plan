import { useEffect, useRef, useState, type FC } from 'react';

import { CircularProgress } from '@mui/material';

import { AISummary } from '@/components/ui/AISummary';

type ReviewsResponse = { reviews?: string[]; rating?: number | null; summary?: string } | null;

// One request per course and term for the whole visit: reopening a popover (or React running
// the effect twice in development) reuses it. A failed request is dropped so a later open retries
const reviewsCache = new Map<string, Promise<ReviewsResponse>>();
function fetchReviewsOnce(params: URLSearchParams): Promise<ReviewsResponse> {
	const key = params.toString();
	let request = reviewsCache.get(key);
	if (!request) {
		request = fetch(`/api/hoagie/course/comments?${key}`).then((response) => {
			if (response.ok) {
				return response.json() as Promise<ReviewsResponse>;
			}
			// A non-OK response (e.g. 404 for a term with no data) means no reviews this time;
			// not kept, so a later open asks again
			reviewsCache.delete(key);
			return null;
		});
		request.catch(() => reviewsCache.delete(key));
		reviewsCache.set(key, request);
	}
	return request;
}

interface ReviewMenuProps {
	dept: string;
	coursenum: string;
	// Stable registrar course id; when given, the backend uses it instead of dept + number
	course_id?: string;
	term_code?: string;
	onRatingLoaded?: (rating: number | null) => void;
	onSummaryLoaded?: (summary: string) => void;
}

export const ReviewMenu: FC<ReviewMenuProps> = ({
	dept,
	coursenum,
	course_id,
	term_code,
	onRatingLoaded,
	onSummaryLoaded,
}) => {
	const [reviews, setReviews] = useState<string[]>([]);
	const [loading, setLoading] = useState<boolean>(true);
	const [summary, setSummary] = useState<string>('');

	// Keep latest callbacks in refs — stable identity, never stale
	const onRatingLoadedRef = useRef(onRatingLoaded);
	const onSummaryLoadedRef = useRef(onSummaryLoaded);
	useEffect(() => {
		onRatingLoadedRef.current = onRatingLoaded;
	}, [onRatingLoaded]);
	useEffect(() => {
		onSummaryLoadedRef.current = onSummaryLoaded;
	}, [onSummaryLoaded]);

	useEffect(() => {
		if (!dept || !coursenum) {
			return;
		}

		let cancelled = false;

		const fetchReviews = async () => {
			try {
				setLoading(true);
				// Clear the previous term's reviews and summary so they can't stay on
				// screen under the new term's label if this request has none
				setReviews([]);
				setSummary('');
				const params = new URLSearchParams({ dept, coursenum });
				if (course_id) {
					params.append('course_id', course_id);
				}
				if (term_code) {
					params.append('term_code', term_code);
				}

				const data = await fetchReviewsOnce(params);
				// Closed, or another course or term asked since: this answer is not shown
				if (cancelled) {
					return;
				}

				if (data?.reviews) {
					setReviews(data.reviews);
				}
				// Always report, including null, so a previous term's rating isn't left on screen
				onRatingLoadedRef.current?.(data?.rating ?? null);
				if (data?.summary) {
					setSummary(data.summary);
					onSummaryLoadedRef.current?.(data.summary);
				}
			} catch (err) {
				if (!cancelled) {
					console.error('Error fetching course reviews:', err);
					setReviews([]);
				}
			} finally {
				// Only clear loading if this effect instance wasn't cancelled
				if (!cancelled) {
					setLoading(false);
				}
			}
		};

		void fetchReviews();
		return () => {
			cancelled = true;
		};

		// Callbacks intentionally excluded — accessed via stable refs above
	}, [dept, coursenum, course_id, term_code, onRatingLoaded, onSummaryLoaded]);

	if (loading) {
		return (
			<div
				style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', padding: '40px' }}
			>
				<CircularProgress size={24} sx={{ color: '#9e9e9e' }} aria-label='Loading reviews' />
			</div>
		);
	}

	if (reviews.length === 0) {
		return <div style={{ fontSize: '0.85rem', color: '#6b6b6b' }}>No reviews yet.</div>;
	}

	return (
		<div style={{ display: 'flex', flexDirection: 'column', paddingBottom: '20px' }}>
			<AISummary summary={summary} />
			{reviews.map((review, index) => (
				<div
					key={index}
					style={{
						fontSize: '0.85rem',
						paddingBottom: index !== reviews.length - 1 ? '12px' : '0px',
						marginBottom: index !== reviews.length - 1 ? '12px' : '0px',
						borderBottom: index !== reviews.length - 1 ? '1px solid #ccc' : 'none',
					}}
				>
					{review}
				</div>
			))}
		</div>
	);
};
