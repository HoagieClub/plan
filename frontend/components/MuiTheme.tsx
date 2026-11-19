'use client';

import type { ReactNode } from 'react';

import { createTheme, ThemeProvider } from '@mui/material/styles';

// MUI Material components (the requirements tree's Typography, Accordion, Button) in the
// app's Poppins instead of MUI's default Roboto, with body text at the app's 14px. Joy UI
// components get the font through --joy-fontFamily-* in globals.css.
const theme = createTheme({
	typography: {
		fontFamily: "var(--font-poppins), 'Poppins', sans-serif",
		body1: { fontSize: '0.875rem' },
	},
});

export function MuiTheme({ children }: { children: ReactNode }) {
	return <ThemeProvider theme={theme}>{children}</ThemeProvider>;
}
