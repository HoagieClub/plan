import type { FC } from 'react';

import { Image } from 'evergreen-ui';

interface SectionTitleProps {
	label: string;
	iconSrc: string;
}

export const SectionTitle: FC<SectionTitleProps> = ({ label, iconSrc }) => (
	<div style={{ display: 'flex', alignItems: 'center', gap: '6px', margin: '10px 0 6px' }}>
		<Image src={iconSrc} alt='' style={{ width: '16px', height: '16px', opacity: 0.55 }} />
		<span
			style={{
				color: '#6b6b6b', // 5.3:1 on white (was #8b8b8b, 3.4:1)
				fontSize: '0.95rem',
				fontWeight: 500,
			}}
		>
			{label}
		</span>
	</div>
);
