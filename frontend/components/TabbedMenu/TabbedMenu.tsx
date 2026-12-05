import { type FC, type KeyboardEvent, useEffect, useRef, useState } from 'react';

import { LoadingComponent } from '@/components/LoadingComponent';
import { RecursiveDropdown } from '@/components/RecursiveDropDown';
import useUserSlice from '@/store/userSlice';

import styles from './TabbedMenu.module.css';

export const TabbedMenu: FC = () => {
	const { academicPlan } = useUserSlice((state) => ({ academicPlan: state.academicPlan }));
	const [activeTab, setActiveTab] = useState<string | null>(null);
	const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

	useEffect(() => {
		const keys = academicPlan && Object.keys(academicPlan);

		// if there's no activeTab or if activeTab no longer exists in academicPlan
		if (!activeTab || (keys && !keys.includes(activeTab))) {
			if (keys && keys.length > 0) {
				setActiveTab(keys[0]);
			} else {
				setActiveTab(null); // Q: is this needed? wouldn't this just make us pass in nulls?
			}
		}
	}, [academicPlan, activeTab]);

	// Check if tabsData is well-defined and not empty
	if (!academicPlan || Object.keys(academicPlan).length === 0) {
		return <LoadingComponent />;
	}

	const keys = Object.keys(academicPlan);
	const currentData = activeTab ? academicPlan[activeTab] : null;

	// Arrow keys, Home and End move between the program tabs (and select, as a tab list does)
	const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
		const last = keys.length - 1;
		const targets: Record<string, number> = {
			ArrowRight: index === last ? 0 : index + 1,
			ArrowLeft: index === 0 ? last : index - 1,
			Home: 0,
			End: last,
		};
		const next = targets[event.key] ?? null;
		if (next === null) {
			return;
		}
		event.preventDefault();
		setActiveTab(keys[next]);
		tabRefs.current[next]?.focus();
	};

	return (
		<div className={styles.tabContainer}>
			<ul className={styles.tabMenu} role='tablist' aria-label='Programs'>
				{keys.map((tabKey, index) => (
					<li
						key={tabKey}
						role='presentation'
						className={tabKey === activeTab ? styles.active : ''}
					>
						<button
							type='button'
							role='tab'
							id={`program-tab-${index}`}
							ref={(button) => {
								tabRefs.current[index] = button;
							}}
							className={styles.tabButton}
							aria-selected={tabKey === activeTab}
							aria-controls='program-tabpanel'
							tabIndex={tabKey === activeTab ? 0 : -1}
							onClick={() => setActiveTab(tabKey)}
							onKeyDown={(event) => onTabKeyDown(event, index)}
						>
							{tabKey}
						</button>
					</li>
				))}
			</ul>
			<div
				className={styles.tabContent}
				id='program-tabpanel'
				role='tabpanel'
				aria-labelledby={activeTab ? `program-tab-${keys.indexOf(activeTab)}` : undefined}
			>
				{activeTab === 'Undeclared' ? (
					<div className='text-sm font-medium text-gray-500'>
						To choose your major and minor(s), select
						<strong> Account Settings </strong>
						within your profile in the top right-hand corner.
					</div>
				) : (
					// Render RecursiveDropdown only if we have valid currentData
					currentData && <RecursiveDropdown key={activeTab} academicPlan={currentData} />
				)}
			</div>
		</div>
	);
};
