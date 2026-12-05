'use client';

import type { SVGProps } from 'react';
import { useEffect } from 'react';

import Image from 'next/image';

import { useModalStore } from '@/store/modalSlice';

type HoagieChef = {
	name: string;
	graduationYear?: string;
	link?: string;
};

const foundingTeam: HoagieChef[] = [
	{
		name: 'Windsor Nguyen',
		graduationYear: '2025',
		link: 'https://www.linkedin.com/in/windsornguyen/',
	},
	{
		name: 'Ijay Narang',
		graduationYear: '2025',
		link: 'https://www.linkedin.com/in/ijay-narang-20b968216/',
	},
	{
		name: 'Kaan Odabas',
		graduationYear: '2025',
		link: 'https://www.linkedin.com/in/kaanbodabas/',
	},
	{
		name: 'George Chiriac',
		graduationYear: '2025',
		link: 'https://www.linkedin.com/in/george-chiriac/',
	},
	{
		name: 'Julia Kashimura',
		graduationYear: '2025',
		link: 'https://www.linkedin.com/in/juliakashimura/',
	},
];

const prevteamLeads: HoagieChef[] = [
	{
		name: 'Hannah Choi',
		graduationYear: '2027',
		link: 'https://www.linkedin.com/in/hannah-e-choi/',
	},
	{
		name: 'Emily You',
		graduationYear: '2027',
		link: 'https://www.linkedin.com/in/emily-you-0a0943215/',
	},
	{
		name: 'Issac Li',
		graduationYear: '2026',
		link: 'https://www.linkedin.com/in/issactli/',
	},
	{
		name: 'Gabriel Marin',
		graduationYear: '2025',
		link: 'https://www.linkedin.com/in/gabriel-marin-/',
	},
];

const teamLeads: HoagieChef[] = [
	{
		name: 'Gary Yang',
		graduationYear: '2027',
		link: 'https://www.linkedin.com/in/garyyang2/',
	},
	{
		name: 'Rishabh Mohapatra',
		graduationYear: '2028',
		link: 'https://www.linkedin.com/in/rmohapatra06',
	},
];

const contributors: HoagieChef[] = [
	{
		name: 'Eric Chen',
		graduationYear: '2029',
		link: 'https://www.linkedin.com/in/eric--c/',
	},
	{
		name: 'Jackson Chen',
		graduationYear: '2030',
		link: 'https://www.linkedin.com/in/jacksonc2630/',
	},
	{
		name: 'Lucy Chen',
		graduationYear: '2027',
		link: 'https://www.linkedin.com/in/lucy-c1/',
	},
	{
		name: 'Grace Ding',
		graduationYear: '2029',
		link: 'https://www.linkedin.com/in/gracetding/',
	},
	{
		name: 'Phu Duong',
		graduationYear: '2028',
		link: 'https://www.linkedin.com/in/phu-duong/',
	},
	{
		name: 'Patrick Fu',
		graduationYear: '2029',
		link: 'https://www.linkedin.com/in/patrickfu25/',
	},
	{
		name: 'Ella Kim',
		graduationYear: '2029',
		link: 'https://www.linkedin.com/in/kim-ella/',
	},
	{
		name: 'Niyathi Kukkapalli',
		graduationYear: '2028',
		link: 'https://www.linkedin.com/in/niyathi-kukkapalli',
	},
	{
		name: 'Sophia Kuncoro',
		graduationYear: '2029',
		link: 'https://www.linkedin.com/in/sophia-kuncoro/',
	},
	{
		name: 'Anna Lau',
		graduationYear: '2029',
		link: 'https://www.linkedin.com/in/anna1au/',
	},
	{
		name: 'David Lee',
		graduationYear: '2027',
		link: 'https://www.linkedin.com/in/davidlee08/',
	},
	{
		name: 'Henry Li',
		graduationYear: '2027',
		link: 'https://www.linkedin.com/in/henryli0508/',
	},
	{
		name: 'Shawn Li',
		graduationYear: '2028',
		link: 'https://www.linkedin.com/in/shawnli14',
	},
	{
		name: 'Vikram Meyyappan',
		graduationYear: '2026',
		link: 'https://www.linkedin.com/in/vikram-meyyappan',
	},
	{
		name: 'Albert Rho',
		graduationYear: '2029',
		link: 'https://www.linkedin.com/in/albert-rho-956b012b3',
	},
	{
		name: 'Luke Sanborn',
		graduationYear: '2028',
		link: 'https://www.linkedin.com/in/luke-sanborn/',
	},
	{
		name: 'Luke Schreiber',
		graduationYear: '2028',
		link: 'https://www.linkedin.com/in/lukekschreiber',
	},
	{
		name: 'Ruoming Shen',
		graduationYear: '2027',
		link: 'https://www.linkedin.com/in/ruomingshen/',
	},
	{
		name: 'Grace Tan',
		graduationYear: '2028',
		link: 'https://www.linkedin.com/in/grace-tan-00449132a/',
	},
	{
		name: 'Emily Tran',
		graduationYear: '2028',
		link: 'https://www.linkedin.com/in/emily-tran-9571b1279/',
	},
	{
		name: 'Lucy Wang',
		graduationYear: '2027',
		link: 'https://www.linkedin.com/in/lucy-wang-50895126a/',
	},
	{
		name: 'Ariel Yuan',
		graduationYear: '2028',
		link: 'https://www.linkedin.com/in/ariel-yuan-1591a723b/',
	},
	{
		name: 'Stephy Zhang',
		graduationYear: '2028',
		link: 'https://www.linkedin.com/in/stephy-zhang/',
	},
	{
		name: 'Linsey Zhong',
		graduationYear: '2028',
		link: 'https://www.linkedin.com/in/linsey-zhong-686a72309/',
	},
];

const LinkedInIcon = (props: SVGProps<SVGSVGElement>) => (
	<svg
		xmlns='http://www.w3.org/2000/svg'
		x='0px'
		y='0px'
		width='36'
		height='36'
		viewBox='0 0 48 48'
		{...props}
	>
		<path
			fill='#0288D1'
			d='M42,37c0,2.762-2.238,5-5,5H11c-2.761,0-5-2.238-5-5V11c0-2.762,2.239-5,5-5h26c2.762,0,5,2.238,5,5V37z'
		/>
		<path
			fill='#FFF'
			d='M12 19H17V36H12zM14.485 17h-.028C12.965 17 12 15.888 12 14.499 12 13.08 12.995 12 14.514 12c1.521 0 2.458 1.08 2.486 2.499C17 15.887 16.035 17 14.485 17zM36 36h-5v-9.099c0-2.198-1.225-3.698-3.192-3.698-1.501 0-2.313 1.012-2.707 1.99C24.957 25.543 25 26.511 25 27v9h-5V19h5v2.616C25.721 20.5 26.85 19 29.738 19c3.578 0 6.261 2.25 6.261 7.274L36 36 36 36z'
		/>
	</svg>
);

const getImagePath = (name: string) => {
	return `/team/${name.toLowerCase().replace(/\s+/g, '-')}.jpg`;
};

const TeamMemberCard = ({ member }: { member: HoagieChef }) => (
	<div className='rounded-lg bg-white p-6 shadow-sm'>
		<div className='h-[180px] w-[180px] overflow-hidden rounded-lg'>
			{/* Both sizes set (cropped to the square box), so Next.js sees no one-sided resize */}
			<Image
				src={getImagePath(member.name)}
				alt={member.name}
				width={180}
				height={180}
				style={{ width: 180, height: 180, objectFit: 'cover' }}
			/>
		</div>
		<h3 className='mt-6 text-xl font-semibold'>{member.name}</h3>
		<div className='flow-root'>
			<p className='float-left text-xl'>{member.graduationYear || 'TBD'}</p>
			{member.link && (
				<a
					href={member.link}
					className='float-right text-gray-400 hover:text-gray-500'
					target='_blank'
					rel='noopener noreferrer'
				>
					<span className='sr-only'>{member.name} on LinkedIn</span>
					<LinkedInIcon className='h-6 w-6' aria-hidden='true' />
				</a>
			)}
		</div>
	</div>
);

const About = () => {
	useEffect(() => {
		useModalStore.setState({ currentPage: 'about' });
	}, []);

	return (
		<>
			<main id='main' className='flex min-h-screen flex-col overflow-x-hidden rounded-xl pt-10'>
				<div className='relative isolate pt-14'>
					<div className='py-12 sm:py-16 lg:pb-20'>
						<div className='mx-auto max-w-7xl px-6 lg:px-8'>
							<div className='text-center text-black'>
								<h1 className='mb-4 text-4xl font-bold sm:text-5xl'>Meet the Team</h1>
								<p className='text-xl'>
									The dedicated team of individuals behind the HoagiePlan project.
								</p>
							</div>
							<div className='mt-16'>
								<h2 className='mb-4 text-center text-3xl font-bold text-black'>Team Leads</h2>
								<div className='flex flex-wrap justify-center gap-6'>
									{teamLeads.map((member) => (
										<TeamMemberCard key={member.name} member={member} />
									))}
								</div>
							</div>
							<div className='mt-16'>
								<h2 className='mb-4 text-center text-3xl font-bold text-black'>Founding Team</h2>
								{/* Wraps like the team leads above: centered and scrollable clipped the first card */}
								<div className='flex flex-wrap justify-center gap-4'>
									{foundingTeam.map((member) => (
										<TeamMemberCard key={member.name} member={member} />
									))}
								</div>
							</div>
							<div className='mt-16'>
								<h2 className='mb-4 text-center text-3xl font-bold text-black'>
									Previous Team Leads
								</h2>
								<div className='flex flex-wrap justify-center gap-6'>
									{prevteamLeads.map((member) => (
										<TeamMemberCard key={member.name} member={member} />
									))}
								</div>
							</div>
							<div className='mt-16'>
								<h2 className='mb-4 text-center text-3xl font-bold text-black'>Contributors</h2>
								<p className='mb-8 text-center text-lg text-black'>
									HoagiePlan would not exist without our amazingly talented team of developers.
								</p>
								<div className='grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3'>
									{contributors.map((contributor) => (
										<div key={contributor.name} className='text-center'>
											<a
												href={contributor.link}
												target='_blank'
												rel='noopener noreferrer'
												className='block text-xl transition-colors hover:text-blue-500'
											>
												{contributor.name}
											</a>
											<div className='flex items-center justify-center text-gray-600'>
												<p className='text-lg'>{contributor.graduationYear || 'TBD'}</p>
												{contributor.link && (
													<a
														href={contributor.link}
														target='_blank'
														rel='noopener noreferrer'
														className='ml-2 text-gray-400 hover:text-blue-500'
														aria-label={`${contributor.name} on LinkedIn`}
													>
														<LinkedInIcon className='h-5 w-5' aria-hidden='true' />
													</a>
												)}
											</div>
										</div>
									))}
								</div>
							</div>
							<div className='mt-16'>
								<h2 className='mb-4 text-center text-3xl font-bold text-black'>Acknowledgements</h2>
								<p className='mx-auto max-w-2xl text-center text-lg text-gray-800'>
									This project was inspired by{' '}
									<a
										href='https://www.tigerpath.io/'
										target='_blank'
										rel='noopener noreferrer'
										className='text-blue-700 underline hover:text-blue-800'
									>
										TigerPath
									</a>
									, a four-year course planner launched in 2018 to help students navigate their
									major and degree requirements. Building on TigerPath&#39;s core functionality, our
									application extends its capabilities by also accommodating minor requirements and
									offering additional planning features tailored to user needs.
								</p>
								<p className='mt-6 text-center text-sm text-gray-600'>
									Made by{' '}
									<a
										href='https://club.hoagie.io'
										target='_blank'
										rel='noopener noreferrer'
										className='font-semibold text-blue-700 underline hover:text-blue-800'
									>
										Hoagie Club
									</a>
									.
								</p>
							</div>
						</div>
					</div>
				</div>
			</main>
		</>
	);
};

export default About;
