'use client';

import { type ReactNode, useState } from 'react';

import createCache from '@emotion/cache';
import { CacheProvider } from '@emotion/react';
import { CssVarsProvider, extendTheme } from '@mui/joy/styles';
import { createTheme, ThemeProvider, THEME_ID as MATERIAL_THEME_ID } from '@mui/material/styles';
import { useServerInsertedHTML } from 'next/navigation';

const POPPINS = "var(--font-poppins), 'Poppins', sans-serif";

// The app's font for both MUI libraries. Joy UI (filters, dialogs, popovers) and MUI Material
// (the requirements tree's Typography, Accordion, Button) each get their own theme: the
// Material one is scoped under its THEME_ID, so it never replaces Joy's. A plain Material
// ThemeProvider did, and Joy components crashed reading typography, palette and variants.
const joyTheme = extendTheme({ fontFamily: { body: POPPINS, display: POPPINS } });
const materialTheme = createTheme({
	typography: {
		fontFamily: POPPINS,
		// Body text at the app's 14px (MUI's default is 16px)
		body1: { fontSize: '0.875rem' },
	},
});

/**
 * Emotion styles rendered on the server go into the document head (through Next's
 * useServerInsertedHTML), not next to the elements that use them. Without this, emotion's
 * server render put a <style> beside the first element (Joy's global CSS variables), the
 * browser moved it to the head before React hydrated, and React reported a hydration mismatch
 * on every page. This is the registry MUI documents for the App Router, written out here
 * rather than adding @mui/material-nextjs.
 */
function EmotionRegistry({ children }: { children: ReactNode }) {
	const [{ cache, flush }] = useState(() => {
		const cache = createCache({ key: 'css' });
		cache.compat = true;
		const insert = cache.insert;
		let inserted: Array<{ name: string; isGlobal: boolean }> = [];
		cache.insert = (...args) => {
			const [selector, serialized] = args;
			if (cache.inserted[serialized.name] === undefined) {
				inserted.push({ name: serialized.name, isGlobal: !selector });
			}
			return insert(...args);
		};
		const flush = () => {
			const names = inserted;
			inserted = [];
			return names;
		};
		return { cache, flush };
	});

	useServerInsertedHTML(() => {
		const names = flush();
		if (names.length === 0) {
			return null;
		}
		let styles = '';
		let dataEmotion = cache.key;
		const globals: ReactNode[] = [];
		for (const { name, isGlobal } of names) {
			const style = cache.inserted[name];
			if (typeof style !== 'string') {
				continue;
			}
			if (isGlobal) {
				globals.push(
					<style
						key={name}
						data-emotion={`${cache.key}-global ${name}`}
						dangerouslySetInnerHTML={{ __html: style }}
					/>
				);
			} else {
				styles += style;
				dataEmotion += ` ${name}`;
			}
		}
		return (
			<>
				{globals}
				{styles !== '' && (
					<style data-emotion={dataEmotion} dangerouslySetInnerHTML={{ __html: styles }} />
				)}
			</>
		);
	});

	return <CacheProvider value={cache}>{children}</CacheProvider>;
}

// Joy only ever runs in light mode here, and its light CSS variables sit on :root, so the
// server and the first client render agree without Joy's InitColorSchemeScript
export function MuiTheme({ children }: { children: ReactNode }) {
	return (
		<EmotionRegistry>
			<CssVarsProvider theme={joyTheme} defaultMode='light'>
				<ThemeProvider theme={{ [MATERIAL_THEME_ID]: materialTheme }}>{children}</ThemeProvider>
			</CssVarsProvider>
		</EmotionRegistry>
	);
}
