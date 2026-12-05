'use client';

// Recent searches dropdown for the empty search box (ARIA combobox, max 5)
import {
	type FC,
	type FocusEvent,
	type KeyboardEvent,
	type RefObject,
	useEffect,
	useRef,
	useState,
} from 'react';

import { RECENT_SEARCHES_MAX } from '@/store/recentSearchesSlice';

const RECENT_MENU_ID = 'calendar-recent-searches';
const optionId = (index: number) => `${RECENT_MENU_ID}-option-${index}`;

/** State and handlers for the search input; spread `inputProps` on the input. */
export function useRecentSearchesMenu(options: {
	searches: string[];
	inputValue: string;
	onSelect: (search: string) => void;
}) {
	const { searches, inputValue, onSelect } = options;
	const [open, setOpen] = useState(false);
	const [activeIndex, setActiveIndex] = useState(-1);
	const inputRef = useRef<HTMLInputElement>(null);
	const containerRef = useRef<HTMLDivElement>(null);
	const shown = searches.slice(0, RECENT_SEARCHES_MAX);
	const visible = open && inputValue === '' && shown.length > 0;

	const close = () => {
		setOpen(false);
		setActiveIndex(-1);
	};

	// The box emptied while focused (after picking a recent search, say): the list comes back
	// without a refocus
	useEffect(() => {
		if (inputValue === '' && inputRef.current && document.activeElement === inputRef.current) {
			setOpen(true);
		}
	}, [inputValue]);

	// Close only when focus leaves both the input and the menu (Clear is a tab stop)
	const onBlur = (event: FocusEvent) => {
		const next = event.relatedTarget as Node | null;
		if (next && (containerRef.current?.contains(next) || next === inputRef.current)) {
			return;
		}
		close();
	};

	const focusInput = () => inputRef.current?.focus();

	const select = (search: string) => {
		close();
		onSelect(search);
	};

	const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
		if (event.key === 'Escape' && visible) {
			event.preventDefault();
			close();
			return;
		}
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			if (inputValue !== '' || shown.length === 0) {
				return;
			}
			event.preventDefault();
			setOpen(true);
			const step = event.key === 'ArrowDown' ? 1 : -1;
			setActiveIndex((index) => (index + step + shown.length) % shown.length);
			return;
		}
		if (event.key === 'Enter' && visible && activeIndex >= 0) {
			event.preventDefault();
			select(shown[activeIndex]);
		}
	};

	return {
		visible,
		shown,
		activeIndex,
		select,
		close,
		focusInput,
		containerRef,
		onMenuBlur: onBlur,
		inputProps: {
			ref: inputRef,
			role: 'combobox' as const,
			'aria-expanded': visible,
			'aria-controls': RECENT_MENU_ID,
			'aria-autocomplete': 'none' as const,
			'aria-activedescendant': visible && activeIndex >= 0 ? optionId(activeIndex) : undefined,
			onFocus: () => setOpen(true),
			onBlur,
			onKeyDown,
		},
	};
}

interface RecentSearchesMenuProps {
	visible: boolean;
	searches: string[];
	activeIndex: number;
	onSelect: (search: string) => void;
	onClear: () => void;
	containerRef: RefObject<HTMLDivElement | null>;
	onBlur: (event: FocusEvent) => void;
}

export const RecentSearchesMenu: FC<RecentSearchesMenuProps> = ({
	visible,
	searches,
	activeIndex,
	onSelect,
	onClear,
	containerRef,
	onBlur,
}) => {
	if (!visible) {
		return null;
	}
	return (
		<div className='recent-searches-menu' ref={containerRef} onBlur={onBlur}>
			<div className='recent-searches-menu__header'>
				<span>Recent searches</span>
				<button
					type='button'
					className='recent-searches-menu__clear'
					// Mouse: keep focus in the input (no blur) so the menu doesn't close first
					onMouseDown={(event) => event.preventDefault()}
					onClick={onClear}
				>
					Clear
				</button>
			</div>
			<ul id={RECENT_MENU_ID} role='listbox' aria-label='Recent searches'>
				{searches.map((search, index) => (
					<li
						key={search}
						id={optionId(index)}
						role='option'
						aria-selected={index === activeIndex}
						className={`recent-searches-menu__option ${index === activeIndex ? 'recent-searches-menu__option--active' : ''}`}
						onMouseDown={(event) => event.preventDefault()}
						onClick={() => onSelect(search)}
						title={search}
					>
						{search}
					</li>
				))}
			</ul>
		</div>
	);
};
