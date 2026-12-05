/**
 * @overview Navigation bar for the Hoagie Plan app with a stateful profile.
 *
 * Copyright © 2021-2025 Hoagie Club and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree or at https://github.com/hoagieclub/plan/LICENSE.
 *
 * Permission is granted under the MIT License to use, copy, modify, merge, publish, distribute, sublicense,
 * and/or sell copies of the software. This software is provided "as-is", without warranty of any kind.
 */

'use client';

import { type ComponentType, type FC, useEffect, useId, useRef, useState } from 'react';

import { type User } from '@auth0/nextjs-auth0/types';
import HelpOutlineIcon from '@mui/icons-material/HelpOutline';
import { Pane, Text, Position, Popover, Avatar, TabNavigation, Tab } from 'evergreen-ui';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { useInitialProfile } from '@/components/ProfileProvider';
import { useSettingsModal } from '@/components/SettingsModal';
import { useTutorialModal } from '@/components/Tutorial/Tutorial';
import { ProfileCard } from '@/lib/hoagie-ui/ProfileCard';
import { hoagiePlan } from '@/lib/hoagie-ui/Theme/themes';
import { useFetchUserProfile } from '@/store/userSlice';

import styles from './Nav.module.css';

export type NavProps = {
	// The name of the app for generating the `hoagie{name}` title.
	name: string;

	// A list of tab objects for the navbar, each with `title` and `href` fields.
	tabs?: Array<{ title: string; href: string }>;

	// Auth0 user
	user: User;

	// A custom component to be used in place of the hoagie logo.
	LogoComponent?: ComponentType;

	// A custom component to be used in place of the header color strip.
	HeaderComponent?: ComponentType;

	// A flag to show the "beta" development disclaimer on the hoagie app logo.
	beta?: boolean;
};

/**
 * The links as a menu button, shown instead of the tab row on narrow windows (Nav.module.css)
 * so the logo, help and avatar always fit
 */
const NavMenu: FC<{ tabs: Array<{ title: string; href: string }>; pathname: string }> = ({
	tabs,
	pathname,
}) => {
	const [open, setOpen] = useState(false);
	const menuId = useId();
	const rootRef = useRef<HTMLDivElement>(null);
	const buttonRef = useRef<HTMLButtonElement>(null);

	// Closes on Esc and on a click anywhere else. Esc puts focus back on the menu button: the
	// focused link is removed with the list, and without this focus falls back to the top of
	// the page, so a keyboard user would have to Tab through everything again
	useEffect(() => {
		if (!open) {
			return;
		}
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === 'Escape') {
				setOpen(false);
				buttonRef.current?.focus();
			}
		};
		const onPointerDown = (event: PointerEvent) => {
			if (!rootRef.current?.contains(event.target as Node)) {
				setOpen(false);
			}
		};
		document.addEventListener('keydown', onKeyDown);
		document.addEventListener('pointerdown', onPointerDown);
		return () => {
			document.removeEventListener('keydown', onKeyDown);
			document.removeEventListener('pointerdown', onPointerDown);
		};
	}, [open]);

	return (
		<div ref={rootRef} className={styles.menu}>
			<button
				ref={buttonRef}
				type='button'
				className={styles.menuButton}
				aria-label='Menu'
				aria-expanded={open}
				aria-controls={menuId}
				onClick={() => setOpen((value) => !value)}
			>
				<svg width='22' height='22' viewBox='0 0 24 24' aria-hidden='true'>
					<path
						d='M4 7h16M4 12h16M4 17h16'
						stroke='currentColor'
						strokeWidth='2'
						strokeLinecap='round'
					/>
				</svg>
			</button>
			{open && (
				<ul id={menuId} className={styles.menuList}>
					{tabs.map((tab) => (
						<li key={tab.title}>
							<Link
								href={tab.href}
								className={styles.menuLink}
								aria-current={pathname === tab.href ? 'page' : undefined}
								onClick={() => setOpen(false)}
							>
								{tab.title}
							</Link>
						</li>
					))}
				</ul>
			)}
		</div>
	);
};

/**
 * Nav is a navbar meant for internal navigations throughout
 * different Hoagie applications.
 */
export const Nav: FC<NavProps> = ({
	name,
	tabs = [],
	user,
	LogoComponent,
	HeaderComponent,
	beta = false,
}) => {
	const { openSettingsModal, settingsModal } = useSettingsModal();
	const theme = hoagiePlan;
	const pathname = usePathname();
	const { openTutorialModal, tutorialModal } = useTutorialModal();

	// The server already sent the profile (ProfileProvider): no need to fetch it again
	useFetchUserProfile(useInitialProfile() ? null : user);

	let tutorialType: string = 'dashboard';
	if (!pathname.includes('/dashboard') && pathname.includes('/calendar')) {
		tutorialType = 'calendar';
	}

	return (
		<Pane elevation={1}>
			{/* First stop for the keyboard: jumps past the nav to the page's main content */}
			<a
				href='#main'
				className={styles.skipLink}
				onClick={(event) => {
					const main = document.querySelector('main');
					if (!main) {
						return;
					}
					event.preventDefault();
					if (!main.hasAttribute('tabindex')) {
						main.setAttribute('tabindex', '-1');
					}
					main.focus();
				}}
			>
				Skip to content
			</a>
			{HeaderComponent ? (
				<HeaderComponent />
			) : (
				// inline style avoids CSS-in-JS timing — header strip was rendering 0px then growing to 6px, shifting the nav bar down
				<div style={{ width: '100%', height: '6px', background: theme.title }} />
			)}
			{/* inline styles avoid CSS-in-JS timing CLS — these three layout panes were
			    shifting as Evergreen injected their styles after first paint */}
			<div
				style={{
					display: 'flex',
					justifyContent: 'center',
					width: '100%',
					height: '52px',
					background: 'white',
				}}
			>
				<div className={styles.row}>
					<Link href='/' className={styles.logo} aria-label={`hoagie${name} home`}>
						<Pane cursor='pointer' position='relative'>
							{LogoComponent ? (
								<LogoComponent />
							) : (
								<Pane>
									{/* spans, not headings: each page's heading outline must start at its own h1 */}
									<Text is='span' display='inline-block' className='hoagie logo' color='gray900'>
										hoagie
									</Text>
									<Text is='span' display='inline-block' className='hoagie logo' color='slate400'>
										{name}
									</Text>
									{beta && (
										<Text className='hoagie beta' position='absolute' color='gray900'>
											(BETA)
										</Text>
									)}
								</Pane>
							)}
						</Pane>
					</Link>
					<div className={styles.right}>
						<div className={styles.tabs}>
							<TabNavigation>
								{tabs.map((tab) => (
									// A real link (href): opens in a new tab, shows its address, and Next
									// handles the navigation
									<Tab
										appearance='secondary'
										key={tab.title}
										is={Link}
										href={tab.href}
										id={tab.title}
										isSelected={pathname === tab.href}
									>
										{tab.title}
									</Tab>
								))}
							</TabNavigation>
						</div>
						<NavMenu tabs={tabs} pathname={pathname} />
						<button
							type='button'
							className={styles.iconButton}
							aria-label='Open tutorial'
							title='Open tutorial'
							onClick={() => openTutorialModal(tutorialType)}
						>
							<HelpOutlineIcon fontSize='medium' style={{ color: theme.colors.blue500 }} />
						</button>
						{user && (
							<Popover
								content={({ close }) => (
									<ProfileCard
										user={user}
										onSettingsClick={() => {
											// Close the menu so it is not left open behind the Settings dialog
											close();
											openSettingsModal();
										}}
									/>
								)}
								position={Position.BOTTOM}
								// Focus moves into the menu (it renders at the end of the page)
								bringFocusInside
								statelessProps={{ 'aria-label': 'Account' }}
							>
								<button type='button' className={styles.iconButton} aria-label='Account'>
									<Avatar
										name={user.name}
										style={{ cursor: 'pointer' }}
										backgroundColor={theme.colors.slate150}
										size={40}
									/>
								</button>
							</Popover>
						)}
						{tutorialModal}
					</div>
				</div>
			</div>
			{settingsModal}
		</Pane>
	);
};
