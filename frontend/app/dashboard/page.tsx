'use client';

import { type FC, Suspense, useEffect } from 'react';

import { Canvas } from '@/app/dashboard/Canvas';
import { useProfile } from '@/components/ProfileProvider';
import { SkeletonApp } from '@/components/SkeletonApp';
import { useModalStore } from '@/store/modalSlice';

// Waits for the profile (useProfile suspends until the server's arrives)
const DashboardContent: FC = () => {
	const profile = useProfile();
	return profile && profile.netId !== '' ? (
		<Canvas profile={profile} columns={2} />
	) : (
		<SkeletonApp />
	);
};

const Dashboard: FC = () => {
	useEffect(() => {
		useModalStore.setState({ currentPage: 'dashboard' });
	}, []);

	return (
		<>
			<main id='main' className='z-10 flex flex-grow rounded pb-0.5vh pl-0.5vw pr-0.5vw pt-0.5vh'>
				<h1 className='sr-only'>Graduation Requirements</h1>
				<Suspense fallback={<SkeletonApp />}>
					<DashboardContent />
				</Suspense>
			</main>
		</>
	);
};

export default Dashboard;
