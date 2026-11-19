import { useMemo, type FC } from 'react';

import {
	GRADING_CATEGORY_LABELS,
	GRADING_CATEGORY_ORDER,
	UNSPECIFIED_GRADING_COLOR,
	getGradingCategory,
	getGradingColor,
	type GradingCategory,
} from '@/utils/gradingColors';
import { isUsableGradingItem } from '@/utils/gradingFallback';

export interface GradingBreakdownItem {
	label: string;
	percent: number;
}

interface GradingBreakdownProps {
	grading: readonly GradingBreakdownItem[] | null | undefined;
	emptyMessage?: string;
}

interface Segment {
	key: string;
	label: string;
	percent: number;
	color: string;
	category: GradingCategory | null;
}

// Totals within this distance of 100 are treated as complete (guards against float noise).
const TOTAL_TOLERANCE = 0.5;

const UNSPECIFIED_STRIPES = `repeating-linear-gradient(135deg, ${UNSPECIFIED_GRADING_COLOR} 0 4px, #f3f4f6 4px 8px)`;

function formatPercent(value: number): string {
	return Number.isInteger(value) ? `${value}%` : `${value.toFixed(1)}%`;
}

function buildSegments(grading: readonly GradingBreakdownItem[]): Segment[] {
	const valid = grading.filter(isUsableGradingItem);

	const withCategory = valid.map((item, index) => ({
		item,
		index,
		category: getGradingCategory(item.label),
	}));

	// Group by category so related components sit next to each other, biggest first.
	withCategory.sort(
		(a, b) =>
			GRADING_CATEGORY_ORDER.indexOf(a.category) - GRADING_CATEGORY_ORDER.indexOf(b.category) ||
			b.item.percent - a.item.percent ||
			a.index - b.index
	);

	const shadeIndex: Partial<Record<GradingCategory, number>> = {};
	return withCategory.map(({ item, index, category }) => {
		const shade = shadeIndex[category] ?? 0;
		shadeIndex[category] = shade + 1;
		return {
			key: `${item.label}-${index}`,
			label: item.label.trim(),
			percent: item.percent,
			color: getGradingColor(category, shade),
			category,
		};
	});
}

/**
 * Stacked bar of a course's grading components with a text legend.
 * The legend is the accessible text alternative and is always rendered; the bar is decorative.
 */
export const GradingBreakdown: FC<GradingBreakdownProps> = ({
	grading,
	emptyMessage = 'No grading information for this term.',
}) => {
	const { segments, total } = useMemo(() => {
		const built = buildSegments(grading ?? []);
		return { segments: built, total: built.reduce((sum, s) => sum + s.percent, 0) };
	}, [grading]);

	if (segments.length === 0) {
		return <div style={{ fontSize: '0.85rem', color: '#6b6b6b' }}>{emptyMessage}</div>;
	}

	const missing = 100 - total;
	const isUnder = missing > TOTAL_TOLERANCE;
	const isOver = missing < -TOTAL_TOLERANCE;

	const barSegments: Segment[] = isUnder
		? [
				...segments,
				{
					key: '__unspecified',
					label: 'Not specified',
					percent: missing,
					color: UNSPECIFIED_GRADING_COLOR,
					category: null,
				},
			]
		: segments;

	return (
		<div style={{ fontSize: '0.85rem' }}>
			<div
				aria-hidden='true'
				style={{
					display: 'flex',
					gap: '2px',
					height: '14px',
					borderRadius: '6px',
					overflow: 'hidden',
					backgroundColor: '#f5f5f5',
				}}
			>
				{barSegments.map((segment) => (
					<div
						key={segment.key}
						title={`${segment.label}: ${formatPercent(segment.percent)}`}
						style={{
							// flex-grow by percent with a zero basis keeps widths proportional,
							// and normalizes automatically when the total is over 100.
							flex: `${segment.percent} 1 0`,
							minWidth: '4px',
							background: segment.category === null ? UNSPECIFIED_STRIPES : segment.color,
						}}
					/>
				))}
			</div>

			<ul
				aria-label='Grading breakdown'
				style={{
					listStyle: 'none',
					margin: '10px 0 0',
					padding: 0,
					display: 'flex',
					flexDirection: 'column',
					gap: '4px',
				}}
			>
				{barSegments.map((segment) => (
					<li
						key={segment.key}
						style={{
							display: 'flex',
							alignItems: 'center',
							gap: '8px',
							color: segment.category === null ? '#6b7280' : '#333',
						}}
					>
						<span
							aria-hidden='true'
							style={{
								flexShrink: 0,
								width: '10px',
								height: '10px',
								borderRadius: '3px',
								background: segment.category === null ? UNSPECIFIED_STRIPES : segment.color,
								border: segment.category === null ? '1px solid #d1d5db' : 'none',
							}}
						/>
						<span style={{ flex: 1, minWidth: 0 }}>
							{segment.label}
							{segment.category !== null && segment.category !== 'other' && (
								<span className='sr-only'> ({GRADING_CATEGORY_LABELS[segment.category]})</span>
							)}
						</span>
						<span style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
							{formatPercent(segment.percent)}
						</span>
					</li>
				))}
			</ul>

			{isOver && (
				<div style={{ marginTop: '6px', fontSize: '0.75rem', color: '#6b7280' }}>
					The listed components add up to {formatPercent(total)}, so the bar is scaled to fit.
				</div>
			)}
		</div>
	);
};
