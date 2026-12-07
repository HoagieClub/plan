import { type FC, useId, useRef, useState } from 'react';

import { XMarkIcon } from '@heroicons/react/20/solid';
import { Slider } from '@mui/joy';

import { formatMinutes12h } from '@/utils/calendarConflicts';
import {
	describeDays,
	describeTimeRange,
	matchingPresetId,
	keepSliderGap,
	rangeToTimes,
	SLIDER_MARKS,
	SLIDER_MAX,
	SLIDER_MIN,
	SLIDER_PAGE_STEP,
	SLIDER_STEP,
	sliderRange,
	TIME_PRESETS,
	timeRangeError,
	type TimeDayFilterValue,
	type Weekday,
	WEEKDAYS,
} from '@/utils/scheduleFilters';

interface TimeDayFilterProps {
	value: TimeDayFilterValue;
	onChange: (value: TimeDayFilterValue) => void;
}

const pillBase =
	'inline-flex cursor-pointer select-none items-center rounded-full border px-2.5 py-1 text-xs font-medium transition-colors';
const pillOff = 'border-gray-300 bg-white text-gray-700 hover:bg-gray-100';
const pillOn = 'border-[#2952cc] bg-[#2952cc] text-white';
const focusRing =
	'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2952cc] focus-visible:ring-offset-1';

// Time-of-day presets (plus a custom range) and weekday toggles for Course Planner search
export const TimeDayFilter: FC<TimeDayFilterProps> = ({ value, onChange }) => {
	const id = useId();
	const presetId = matchingPresetId(value);
	const [customOpen, setCustomOpen] = useState(presetId === null);
	const selected = customOpen ? 'custom' : (presetId ?? 'custom');
	const error = timeRangeError(value);
	const sliderRef = useRef<HTMLDivElement>(null);

	const toggleDay = (day: Weekday) => {
		const days = value.days.includes(day)
			? value.days.filter((d) => d !== day)
			: [...value.days, day];
		onChange({ ...value, days });
	};

	return (
		<div className='flex flex-col gap-4'>
			<fieldset>
				<legend className='mb-1.5 text-sm font-medium text-gray-900'>Days</legend>
				<div className='flex flex-wrap items-center gap-1.5'>
					{WEEKDAYS.map((day) => {
						const on = value.days.includes(day.value);
						return (
							<button
								key={day.value}
								type='button'
								aria-pressed={on}
								aria-label={day.label}
								title={day.label}
								onClick={() => toggleDay(day.value)}
								className={`${pillBase} min-w-[2.25rem] justify-center ${on ? pillOn : pillOff} ${focusRing}`}
							>
								{day.value}
							</button>
						);
					})}
					<span className='mx-1 h-4 w-px bg-gray-300' aria-hidden='true' />
					<button
						type='button'
						onClick={() => onChange({ ...value, days: WEEKDAYS.map((d) => d.value) })}
						className={`rounded px-1.5 py-0.5 text-xs font-medium text-[#2952cc] hover:underline ${focusRing}`}
					>
						All
					</button>
					<button
						type='button'
						onClick={() => onChange({ ...value, days: [] })}
						className={`rounded px-1.5 py-0.5 text-xs font-medium text-[#2952cc] hover:underline ${focusRing}`}
					>
						None
					</button>
				</div>
			</fieldset>
			<fieldset>
				<legend className='mb-1.5 text-sm font-medium text-gray-900'>Time of day</legend>
				<div className='flex flex-wrap gap-1.5'>
					{[
						...TIME_PRESETS.map((p) => ({ id: p.id, label: p.label, preset: p })),
						{ id: 'custom', label: 'Custom', preset: null },
					].map(({ id: optionId, label, preset }) => (
						<label
							key={optionId}
							className='relative'
							onClick={(event) => {
								// A pointer click on Custom moves on to the slider; keys stay in the pill group
								if (!preset && event.detail > 0) {
									requestAnimationFrame(() => sliderRef.current?.querySelector('input')?.focus());
								}
							}}
						>
							<input
								type='radio'
								name={`${id}-time`}
								className='peer sr-only'
								checked={selected === optionId}
								onChange={() => {
									if (!preset) {
										setCustomOpen(true);
										return;
									}
									setCustomOpen(false);
									onChange({ ...value, startTime: preset.startTime, endTime: preset.endTime });
								}}
							/>
							<span
								className={`${pillBase} ${selected === optionId ? pillOn : pillOff} peer-focus-visible:ring-2 peer-focus-visible:ring-[#2952cc] peer-focus-visible:ring-offset-1`}
							>
								{label}
							</span>
						</label>
					))}
				</div>
				<div ref={sliderRef}>
					<TimeRangeSlider
						value={value}
						onChange={(next) => {
							// The pill follows the slider: a preset's exact window lights that preset
							setCustomOpen(false);
							onChange(next);
						}}
					/>
				</div>
				{error && (
					<p id={`${id}-time-error`} role='alert' className='mt-1 text-xs text-red-600'>
						{error}
					</p>
				)}
			</fieldset>
		</div>
	);
};

// Time window (PLAN-10 Figma), always under the pills: the two times above a two-handle slider
// over 8 AM-11 PM, ticks every 3 hours. A thumb at either end of the scale means no bound there,
// so the full range is "Any time" and sends no start or end.
const TimeRangeSlider: FC<TimeDayFilterProps> = ({ value, onChange }) => {
	const id = useId();
	const [start, end] = sliderRange(value);
	const readout = 'rounded-md bg-gray-100 px-2.5 py-1 text-sm tabular-nums text-gray-900';
	return (
		<div className='mt-3 max-w-xl'>
			<div className='flex items-center gap-2' aria-hidden='true'>
				<span className={readout}>{formatMinutes12h(start)}</span>
				<span className='text-gray-500'>:</span>
				<span className={readout}>{formatMinutes12h(end)}</span>
			</div>
			<p id={`${id}-hint`} className='sr-only'>
				Move the handles to choose the earliest start and the latest end. A handle at either end of
				the scale means no limit on that side.
			</p>
			<Slider
				value={[start, end]}
				min={SLIDER_MIN}
				max={SLIDER_MAX}
				step={SLIDER_STEP}
				shiftStep={SLIDER_PAGE_STEP}
				marks={SLIDER_MARKS}
				disableSwap
				getAriaLabel={(index) => (index === 0 ? 'Earliest start' : 'Latest end')}
				getAriaValueText={(minutes) => formatMinutes12h(minutes)}
				slotProps={{ input: { 'aria-describedby': `${id}-hint` } }}
				onChange={(_, next, activeThumb) => {
					// Never an empty window: the handles stay at least one step apart
					const [a, b] = keepSliderGap(next as number[], activeThumb);
					onChange({ ...value, ...rangeToTimes([a, b]) });
				}}
				sx={{
					mt: 1,
					mx: 1,
					width: 'calc(100% - 16px)',
					'--Slider-trackSize': '4px',
					'--Slider-thumbSize': '18px',
					'--Slider-thumbWidth': '18px',
					'--Slider-markSize': '4px',
					'--Slider-trackBackground': '#6b7280',
					'--Slider-railBackground': '#e5e7eb',
					'--Slider-thumbBackground': '#ffffff',
					'--Slider-thumbColor': '#6b7280',
					'& .MuiSlider-thumb': { border: '2px solid #4b5563' },
					'& .MuiSlider-thumb.Mui-focusVisible': {
						outline: '2px solid #2952cc',
						outlineOffset: '2px',
					},
					'& .MuiSlider-markLabel': { fontSize: '0.7rem', color: '#4b5563' },
					// The end labels start / finish at their mark instead of centering on it, so
					// they stay inside the box instead of spilling past its edges
					'& .MuiSlider-markLabel[data-index="0"]': { transform: 'none' },
					[`& .MuiSlider-markLabel[data-index="${SLIDER_MARKS.length - 1}"]`]: {
						transform: 'translateX(-100%)',
					},
				}}
			/>
		</div>
	);
};

interface ScheduleFilterChipsProps {
	value: TimeDayFilterValue;
	onChange: (value: TimeDayFilterValue) => void;
}

// Removable chips summarising the active time/day filters
export const ScheduleFilterChips: FC<ScheduleFilterChipsProps> = ({ value, onChange }) => {
	const chips: { key: string; label: string; onRemove: () => void }[] = [];
	const timeLabel = describeTimeRange(value);
	if (timeLabel && !timeRangeError(value)) {
		chips.push({
			key: 'time',
			label: timeLabel,
			onRemove: () => onChange({ ...value, startTime: null, endTime: null }),
		});
	}
	const daysLabel = describeDays(value);
	if (daysLabel) {
		chips.push({ key: 'days', label: daysLabel, onRemove: () => onChange({ ...value, days: [] }) });
	}
	if (chips.length === 0) {
		return null;
	}

	return (
		<ul className='flex flex-wrap gap-1.5' aria-label='Active time filters'>
			{chips.map((chip) => (
				<li
					key={chip.key}
					className='inline-flex items-center gap-1 rounded-full bg-[#ebf0ff] py-0.5 pl-2 pr-1 text-xs font-medium text-[#1f3d99]'
				>
					{chip.label}
					<button
						type='button'
						onClick={(event) => {
							// The chip goes away under the focus: on to the next chip, else the search box
							const list = event.currentTarget.closest('ul');
							const index = chips.indexOf(chip);
							chip.onRemove();
							requestAnimationFrame(() => {
								const left = list?.isConnected
									? [...list.querySelectorAll<HTMLElement>('button[aria-label^="Remove filter"]')]
									: [];
								(
									left[Math.min(index, left.length - 1)] ??
									document.querySelector<HTMLElement>('input[placeholder="Search courses"]')
								)?.focus();
							});
						}}
						aria-label={`Remove filter: ${chip.label}`}
						className={`rounded-full p-0.5 hover:bg-[#dce5ff] ${focusRing}`}
					>
						<XMarkIcon className='h-3 w-3' aria-hidden='true' />
					</button>
				</li>
			))}
		</ul>
	);
};
