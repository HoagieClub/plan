'use client';

import type { ReactNode } from 'react';

import { CssVarsProvider, extendTheme } from '@mui/joy/styles';
import { createTheme, ThemeProvider, THEME_ID as MATERIAL_THEME_ID } from '@mui/material/styles';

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

export function MuiTheme({ children }: { children: ReactNode }) {
	return (
		<CssVarsProvider theme={joyTheme} defaultMode='light'>
			<ThemeProvider theme={{ [MATERIAL_THEME_ID]: materialTheme }}>{children}</ThemeProvider>
		</CssVarsProvider>
	);
}
