import { Fragment, type ReactNode } from 'react';

const TAG = /<(\/?)([a-z][a-z0-9]*)\b[^>]*>/gi;

/**
 * A course description from the registrar, which marks titles up with HTML (<i>Iliad</i>), as
 * React elements: italics and bold kept, <br> as a line break, any other tag dropped. Built from
 * text nodes, never set as HTML, so nothing in the description can run as markup.
 */
export function formatDescription(text: string): ReactNode[] {
	const out: ReactNode[] = [];
	let italic = 0;
	let bold = 0;
	let last = 0;

	const pushText = (value: string) => {
		if (!value) {
			return;
		}
		let node: ReactNode = value;
		if (italic) {
			node = <em>{node}</em>;
		}
		if (bold) {
			node = <strong>{node}</strong>;
		}
		out.push(<Fragment key={out.length}>{node}</Fragment>);
	};

	for (const match of text.matchAll(TAG)) {
		pushText(text.slice(last, match.index));
		last = match.index + match[0].length;
		const closing = match[1] === '/';
		const name = match[2].toLowerCase();
		if (name === 'br') {
			out.push(<br key={out.length} />);
		} else if (name === 'i' || name === 'em') {
			italic = Math.max(0, italic + (closing ? -1 : 1));
		} else if (name === 'b' || name === 'strong') {
			bold = Math.max(0, bold + (closing ? -1 : 1));
		}
	}
	pushText(text.slice(last));
	return out;
}
