import { type FC, useId, useState } from 'react';

import { XMarkIcon } from '@heroicons/react/20/solid';

import {
	describeDays,
	describeTimeRange,
	matchingPresetId,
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
const pillOn = 'border-purple-700 bg-purple-700 text-white';
const focusRing =
	'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500 focus-visible:ring-offset-1';

// Time-of-day presets (plus a custom range) and weekday toggles for Course Planner search
export const TimeDayFilter: FC<TimeDayFilterProps> = ({ value, onChange }) => {
	const id = useId();
	const presetId = matchingPresetId(value);
	const [customOpen, setCustomOpen] = useState(presetId === null);
	const selected = customOpen ? 'custom' : (presetId ?? 'custom');
	const error = timeRangeError(value);

	const toggleDay = (day: Weekday) => {
		const days = value.days.includes(day)
			? value.days.filter((d) => d !== day)
			: [...value.days, day];
		onChange({ ...value, days });
	};

	return (
		<div className='flex flex-col gap-4'>
			<fieldset>
				<legend className='mb-1.5 text-sm font-medium text-gray-900'>Time of day</legend>
				<div className='flex flex-wrap gap-1.5'>
					{[
						...TIME_PRESETS.map((p) => ({ id: p.id, label: p.label, preset: p })),
						{ id: 'custom', label: 'Custom', preset: null },
					].map(({ id: optionId, label, preset }) => (
						<label key={optionId} className='relative'>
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
								className={`${pillBase} ${selected === optionId ? pillOn : pillOff} peer-focus-visible:ring-2 peer-focus-visible:ring-purple-500 peer-focus-visible:ring-offset-1`}
							>
								{label}
							</span>
						</label>
					))}
				</div>
				{selected === 'custom' && (
					<div className='mt-2 flex flex-wrap items-end gap-3'>
						<label className='flex flex-col text-xs text-gray-700'>
							Starts at or after
							<input
								type='time'
								step={300}
								className={`mt-0.5 rounded-md border border-gray-300 px-2 py-1 text-sm ${focusRing}`}
								value={value.startTime ?? ''}
								aria-describedby={error ? `${id}-time-error` : undefined}
								onChange={(e) => onChange({ ...value, startTime: e.target.value || null })}
							/>
						</label>
						<label className='flex flex-col text-xs text-gray-700'>
							Ends by
							<input
								type='time'
								step={300}
								className={`mt-0.5 rounded-md border border-gray-300 px-2 py-1 text-sm ${focusRing}`}
								value={value.endTime ?? ''}
								aria-describedby={error ? `${id}-time-error` : undefined}
								onChange={(e) => onChange({ ...value, endTime: e.target.value || null })}
							/>
						</label>
					</div>
				)}
				{error && (
					<p id={`${id}-time-error`} role='alert' className='mt-1 text-xs text-red-600'>
						{error}
					</p>
				)}
			</fieldset>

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
						className={`rounded px-1.5 py-0.5 text-xs font-medium text-purple-700 hover:underline ${focusRing}`}
					>
						All
					</button>
					<button
						type='button'
						onClick={() => onChange({ ...value, days: [] })}
						className={`rounded px-1.5 py-0.5 text-xs font-medium text-purple-700 hover:underline ${focusRing}`}
					>
						None
					</button>
				</div>
				<p className='mt-1 text-xs text-gray-500'>Selected days only. Leave empty for any day.</p>
			</fieldset>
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
					className='inline-flex items-center gap-1 rounded-full bg-purple-100 py-0.5 pl-2 pr-1 text-xs font-medium text-purple-800'
				>
					{chip.label}
					<button
						type='button'
						onClick={chip.onRemove}
						aria-label={`Remove filter: ${chip.label}`}
						className={`rounded-full p-0.5 hover:bg-purple-200 ${focusRing}`}
					>
						<XMarkIcon className='h-3 w-3' aria-hidden='true' />
					</button>
				</li>
			))}
		</ul>
	);
};
