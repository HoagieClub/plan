export const terms: { [key: string]: string } = {
	'Spring 2027': '1274',
	'Fall 2026': '1272',
	'Spring 2026': '1264',
	'Fall 2025': '1262',
	'Spring 2025': '1254',
	'Fall 2024': '1252',
	'Spring 2024': '1244',
	'Fall 2023': '1242',
	'Spring 2023': '1234',
	'Fall 2022': '1232',
	'Spring 2022': '1224',
	'Fall 2021': '1222',
	'Spring 2021': '1214',
	'Fall 2020': '1212',
};

export const termsInverse: { [key: string]: string } = {
	'1274': 'Spring 2027',
	'1272': 'Fall 2026',
	'1264': 'Spring 2026',
	'1262': 'Fall 2025',
	'1254': 'Spring 2025',
	'1252': 'Fall 2024',
	'1244': 'Spring 2024',
	'1242': 'Fall 2023',
	'1234': 'Spring 2023',
	'1232': 'Fall 2022',
	'1224': 'Spring 2022',
	'1222': 'Fall 2021',
	'1214': 'Spring 2021',
	'1212': 'Fall 2020',
};

/** "Spring 2027" -> "S27", "Fall 2026" -> "F26" (anything else is returned unchanged). */
export function abbreviateTerm(name: string): string {
	const match = /^(Spring|Summer|Fall|Winter) \d{2}(\d{2})$/.exec(name);
	return match ? `${match[1].charAt(0)}${match[2]}` : name;
}
