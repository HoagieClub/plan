import type { CSSProperties, HTMLAttributes, ReactNode, Ref, RefCallback } from 'react';
import { forwardRef, useEffect, useRef, useState } from 'react'; // todo: forwardRef not needed in react19

import { cn } from '@/lib/utils';

import styles from './Container.module.css';

export type ContainerProps = {
	children: ReactNode;
	columns?: number;
	label?: string | ReactNode;
	style?: CSSProperties;
	horizontal?: boolean;
	hover?: boolean;
	handleProps?: HTMLAttributes<HTMLDivElement | HTMLButtonElement>;
	scrollable?: boolean;
	shadow?: boolean;
	placeholder?: boolean;
	unstyled?: boolean;
	height?: string | number;
	// Show whole rows of chips only, scrolling for the rest, with "+N more" when some are hidden
	wholeRows?: boolean;
	onClick?(): void;
	onRemove?(): void;
};

export const Container = forwardRef<HTMLDivElement | HTMLButtonElement, ContainerProps>(
	(
		{
			children,
			columns = 1,
			horizontal,
			hover,
			onClick,
			label,
			placeholder,
			style,
			scrollable,
			shadow,
			unstyled,
			height,
			wholeRows,
			...props
		}: ContainerProps,
		ref: Ref<HTMLDivElement | HTMLButtonElement>
	) => {
		const Component = onClick ? 'button' : 'div';
		const rootRef = useRef<HTMLDivElement | HTMLButtonElement | null>(null);
		const setRef: RefCallback<HTMLDivElement | HTMLButtonElement> = (instance) => {
			rootRef.current = instance;
			if (typeof ref === 'function') {
				ref(instance);
			}
		};
		const { listHeight, hidden } = useWholeRows(rootRef, Boolean(wholeRows), columns);

		return (
			<Component
				{...props}
				ref={setRef}
				style={
					{
						...style,
						'--columns': columns,
						height: height,
					} as CSSProperties
				}
				className={cn(
					styles.Container,
					unstyled && styles.unstyled,
					horizontal && styles.horizontal,
					hover && styles.hover,
					placeholder && styles.placeholder,
					scrollable && styles.scrollable,
					shadow && styles.shadow
				)}
				onClick={onClick}
				tabIndex={onClick ? 0 : undefined}
			>
				{label ? <div className={styles.Header}>{label}</div> : null}
				{placeholder ? (
					children
				) : (
					<ul
						className={wholeRows ? styles.wholeRows : undefined}
						style={listHeight === null ? undefined : { maxHeight: listHeight }}
					>
						{children}
					</ul>
				)}
				{hidden > 0 && (
					<span className={styles.more} aria-hidden='true'>
						+{hidden} more
					</span>
				)}
			</Component>
		);
	}
);

Container.displayName = 'Container';

// Height of the "+N more" line under the rows (Container.module.css .more)
const MORE_LINE_PX = 18;

/**
 * The list height that shows whole rows of chips only (never half a chip), and how many chips
 * are scrolled out of view. Measured from the box, its header and the first chip.
 */
function useWholeRows(
	rootRef: { current: HTMLElement | null },
	enabled: boolean,
	columns: number
): { listHeight: number | null; hidden: number } {
	const [state, setState] = useState<{ listHeight: number | null; hidden: number }>({
		listHeight: null,
		hidden: 0,
	});
	useEffect(() => {
		const root = rootRef.current;
		if (!enabled || !root || typeof ResizeObserver === 'undefined') {
			return;
		}
		const measure = () => {
			const list = root.querySelector('ul');
			const first = list?.querySelector('li');
			if (!list || !first) {
				setState((old) =>
					old.listHeight === null && old.hidden === 0 ? old : { listHeight: null, hidden: 0 }
				);
				return;
			}
			const header =
				root.firstElementChild === list ? 0 : (root.firstElementChild as HTMLElement).offsetHeight;
			const style = getComputedStyle(list);
			const gap = parseFloat(style.rowGap) || 0;
			const padTop = parseFloat(style.paddingTop) || 0;
			const row = first.getBoundingClientRect().height;
			const fit = (room: number) => Math.max(1, Math.floor((room + gap) / (row + gap)));
			const room = root.clientHeight - header - padTop;
			let rows = fit(room);
			if (list.children.length > rows * columns) {
				// Leave room for the "+N more" line
				rows = fit(room - MORE_LINE_PX);
			}
			const listHeight = Math.ceil(padTop + rows * row + (rows - 1) * gap);
			const hidden = Math.max(0, list.children.length - rows * columns);
			setState((old) =>
				old.listHeight === listHeight && old.hidden === hidden ? old : { listHeight, hidden }
			);
		};
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(root);
		const list = root.querySelector('ul');
		if (list) {
			observer.observe(list);
		}
		const mutations = new MutationObserver(measure);
		if (list) {
			mutations.observe(list, { childList: true });
		}
		return () => {
			observer.disconnect();
			mutations.disconnect();
		};
	}, [rootRef, enabled, columns]);
	return state;
}
