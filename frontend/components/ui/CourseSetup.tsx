import { type FC } from 'react';

import { getSectionColor } from '@/utils/sectionColors';

// "1 Lab", "2 Labs", "2 Classes" (it read "2 Classs")
function plural(count: number, type: string): string {
	if (count === 1) {
		return type;
	}
	return /(s|sh|ch|x|z)$/i.test(type) ? `${type}es` : `${type}s`;
}

interface CourseSetupItem {
	class_type: string;
	count: number;
	duration?: number;
}

interface CourseSetupProps {
	courseSetup: CourseSetupItem[];
}

export const CourseSetup: FC<CourseSetupProps> = ({ courseSetup }) => {
	return (
		<div
			style={{
				backgroundColor: '#f5f5f5',
				// padding: '6px 16px',
				borderRadius: '6px',
				fontSize: '0.85rem',
			}}
		>
			{courseSetup.length > 0 ? (
				<>
					<div
						style={{
							fontWeight: 600,
							color: '#333',
							fontSize: '0.85rem',
						}}
					>
						{courseSetup.map((item, idx) => (
							<span key={item.class_type}>
								{item.count} {plural(item.count, item.class_type)}
								{idx < courseSetup.length - 1 ? ', ' : ''}
							</span>
						))}
					</div>
					<div
						style={{ borderBottom: '1px solid #e0e0e0', marginTop: '6px', marginBottom: '10px' }}
					/>
					<div style={{ paddingBottom: '3px', display: 'flex', gap: '2px', flexWrap: 'wrap' }}>
						{courseSetup.map((item, idx) => {
							const config = getSectionColor[item.class_type] || getSectionColor['Unknown'];
							const isFirst = idx === 0;
							const isLast = idx === courseSetup.length - 1;
							const weight = item.count * (item.duration ?? 1);
							return (
								<div
									key={item.class_type}
									style={{
										textAlign: 'center',
										fontWeight: 600,
										flex: weight,
										minWidth: '40px',
										overflow: 'hidden',
										borderTopLeftRadius: isFirst ? '6px' : 0,
										borderBottomLeftRadius: isFirst ? '6px' : 0,
										borderTopRightRadius: isLast ? '6px' : 0,
										borderBottomRightRadius: isLast ? '6px' : 0,
									}}
								>
									<div
										style={{
											backgroundColor: config.color,
											// Dark ink: white on these 400-level colors was 2.7:1 or less
											color: '#1f2937',
											fontSize: '0.85rem',
											fontWeight: 'bold',
											padding: '4px 0',
										}}
									>
										{config.abbr}
									</div>
									<div
										style={{
											backgroundColor: config.lightColor ?? config.color + '99',
											// Dark ink on the light tint: about 8:1 (white was 1.8:1)
											color: '#1f2937',
											fontSize: '0.75rem',
											padding: '3px 0',
										}}
									>
										{item.duration} m.
									</div>
								</div>
							);
						})}
					</div>
				</>
			) : (
				<div style={{ color: '#6b6b6b', fontStyle: 'italic', padding: '8px 0' }}>
					No section information available
				</div>
			)}
		</div>
	);
};
