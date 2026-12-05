import { strictEqual } from 'node:assert';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';

import { formatDescription } from './courseDescription';

const html = (text: string) => renderToStaticMarkup(<>{formatDescription(text)}</>);

test('keeps italics and bold, drops other tags, never passes markup through', () => {
	strictEqual(
		html("Homer's <i>Iliad</i> and <I>Odyssey</I>"),
		'Homer&#x27;s <em>Iliad</em> and <em>Odyssey</em>'
	);
	strictEqual(html('<b>Note<br/>two</b>'), '<strong>Note</strong><br/><strong>two</strong>');
	strictEqual(html('<p>a</p><script>alert(1)</script>'), 'aalert(1)');
	strictEqual(html('<a href="x" onclick="y">link</a> 3 < 4'), 'link 3 &lt; 4');
	strictEqual(html('stray </i> close'), 'stray  close');
});
