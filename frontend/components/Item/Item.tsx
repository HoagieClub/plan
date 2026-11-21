import { type CSSProperties, type ReactNode } from 'react';
import { memo, forwardRef, useEffect } from 'react'; // todo: not needed in react19

import { InfoComponentPopOver } from '@/components/InfoComponent/InfoComponentPopOver';
import { cn } from '@/lib/utils';
import type { Course } from '@/types';

import infoStyles from '../InfoComponent/InfoComponent.module.css';

import { Remove } from './components';
import styles from './Item.module.css';

import type { DraggableAttributes, DraggableSyntheticListeners } from '@dnd-kit/core';
import type { Transform } from '@dnd-kit/utilities';

export type Props = {
	dragOverlay?: boolean;
	color_primary?: string;
	color_secondary?: string;
	disabled?: boolean;
	dragging?: boolean;
	handle?: boolean;
	handleProps?: (element: HTMLElement | null) => void | undefined;
	// dnd-kit's attributes for the drag handle (role description, instructions, pressed state)
	handleAttributes?: DraggableAttributes;
	height?: number;
	index?: number;
	fadeIn?: boolean;
	transform?: Transform | null;
	listeners?: DraggableSyntheticListeners;
	sorting?: boolean;
	style?: CSSProperties;
	transition?: string | null;
	wrapperStyle?: CSSProperties;
	value: ReactNode; // Note: This should be the text that appears on the course card
	// Backing course record, used to identify the exact course for the info
	// popover instead of guessing from the (possibly multi-crosslisting) label.
	course?: Course;
	onRemove?(): void;
	// The chip's list item already comes from its row (the virtualized search results): its own
	// <li> is then not a list item (role none), as it has no list of its own
	inListItem?: boolean;
};

export const Item = memo(
	forwardRef<HTMLLIElement, Props>(
		(
			{
				color_primary,
				color_secondary,
				course,
				dragOverlay,
				dragging,
				disabled,
				fadeIn,
				handle,
				handleProps,
				handleAttributes,
				// TODO: need?: height,
				index,
				listeners,
				onRemove,
				sorting,
				style,
				transition,
				transform,
				value,
				wrapperStyle,
				inListItem,
				...props
			},
			ref
		) => {
			// Grabbing cursor style on overlay
			useEffect(() => {
				if (!dragOverlay) {
					return;
				}
				document.body.style.cursor = 'grabbing';
				return () => {
					document.body.style.cursor = '';
				};
			}, [dragOverlay]);

			// `value` is `${course_id}|${crosslistings}`; the course id pins the info
			// popover to this exact course even when another course shares the code text.
			const idText = value.toString();
			const idCourseId = idText.includes('|') ? idText.split('|')[0] : undefined;
			const label = idText.split('|')[1] ?? '';

			let tabIndex: number | undefined;
			if (disabled) {
				tabIndex = -1;
			} else if (!handle) {
				tabIndex = 0;
			}

			return (
				<li
					role={inListItem ? 'none' : undefined}
					className={cn(
						styles.Wrapper,
						fadeIn && styles.fadeIn,
						sorting && styles.sorting,
						dragOverlay && styles.dragOverlay
					)}
					style={
						{
							...wrapperStyle,
							transition: [transition, wrapperStyle.transition].filter(Boolean).join(', '),
							'--translate-x': transform?.x != null ? `${Math.round(transform?.x)}px` : undefined,
							'--translate-y': transform?.y != null ? `${Math.round(transform?.y)}px` : undefined,
							'--scale-x': transform?.scaleX != null ? `${transform?.scaleX}` : undefined,
							'--scale-y': transform?.scaleY != null ? `${transform?.scaleY}` : undefined,
							'--index': index,
							'--color_primary': color_primary,
							'--color_secondary': color_secondary,
						} as CSSProperties
					}
					ref={ref}
				>
					<div
						className={cn(
							styles.Item,
							dragging && styles.dragging,
							handle && styles.withHandle,
							dragOverlay && styles.dragOverlay,
							disabled && styles.disabled,
							color_primary && styles.color_primary,
							color_secondary && styles.color_secondary
						)}
						style={style}
						data-cypress='draggable-item'
						{...(!handle && !disabled ? listeners : undefined)}
						{...props}
						tabIndex={tabIndex}
					>
						{/* Text Container for InfoComponent */}
						<div className={styles.TextContainer}>
							{!disabled ? (
								<InfoComponentPopOver
									value={value.toString().split('|')[1] ?? ''}
									dept={course?.department_code}
									coursenum={course ? String(course.catalog_number) : undefined}
									courseId={course ? String(course.course_id) : idCourseId}
								>
									{/* A button, so the course details open from the keyboard too; the mouse goes
									    to the move target over it, whose click opens the same details */}
									<button
										type='button'
										className={cn(infoStyles.Action, styles.LabelButton)}
										aria-label={`Details for ${label}`}
										style={{
											maxWidth: '100%',
											overflow: 'hidden',
											whiteSpace: 'nowrap',
											textOverflow: 'ellipsis',
										}}
									>
										{label}
									</button>
									{/* The whole chip is the drag target (no handle icon): a press that moves
									    drags; a plain click bubbles to the popover and opens the details. The
									    remove button sits above it, so a press on it never drags. */}
									{handle ? (
										<button
											type='button'
											ref={handleProps}
											{...handleAttributes}
											{...listeners}
											className={styles.MoveTarget}
											aria-label={`Move ${label}`}
											data-cypress='draggable-handle'
											onClick={(event) => {
												// Enter or Space picks the chip up instead: keep the popover closed
												if (event.detail === 0) {
													event.stopPropagation();
												}
											}}
										/>
									) : null}
								</InfoComponentPopOver>
							) : (
								(value.toString().split('|')[1] ?? '')
							)}
						</div>

						{/* Actions Container for the Remove button */}
						{/* Only where removing means something (not on search results, where the
						    button did nothing and opened the course popover) */}
						{!disabled && onRemove ? (
							<span className={styles.Actions}>
								<Remove
									className={styles.Remove}
									onClick={onRemove}
									aria-label={`Remove ${label}`}
								/>
							</span>
						) : null}
					</div>
				</li>
			);
		}
	)
);
