import type { CSSProperties, HTMLAttributes, ReactNode, Ref, RefCallback } from 'react';
import { forwardRef } from 'react'; // todo: not needed in react19, https://x.com/delba_oliveira/status/1864779386458624219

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
	// The children bring their own list (react-window's role="list"): the box's <ul> is then
	// only a frame (role none), so a list never sits directly inside a list
	listInside?: boolean;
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
			listInside,
			...props
		}: ContainerProps,
		ref: Ref<HTMLDivElement | HTMLButtonElement>
	) => {
		const Component = onClick ? 'button' : 'div';
		const setRef: RefCallback<HTMLDivElement | HTMLButtonElement> = (instance) => {
			if (typeof ref === 'function') {
				ref(instance);
			}
		};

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
				{placeholder ? children : <ul role={listInside ? 'none' : undefined}>{children}</ul>}
			</Component>
		);
	}
);

Container.displayName = 'Container';
