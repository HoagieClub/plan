// The API proxy's answer from the backend's response (app/api/hoagie/[...path]/route.ts)
import { NextResponse } from 'next/server';

import type { RequestInit } from 'next/dist/server/web/spec-extension/request';

export async function proxyRequest(url: string, fetchReq: RequestInit) {
	try {
		const response = await fetch(url, fetchReq);

		if (!response.ok) {
			const errorText = await response.text();
			return NextResponse.json({ error: errorText }, { status: response.status });
		} else if (response.status === 204) {
			// No body: NextResponse.json would throw ("Invalid response status code 204")
			return new NextResponse(null, { status: 204 });
		} else {
			// Decode based on content-type (for json and calendar files)
			const contentType = response.headers.get('content-type');

			if (contentType && contentType.includes('text/calendar')) {
				const calendarText = await response.text();
				return new NextResponse(calendarText, {
					status: response.status,
					headers: {
						'Content-Type': 'text/calendar',
					},
				});
			} else {
				const data = await response.json();
				return NextResponse.json(data, { status: response.status });
			}
		}
	} catch (error: unknown) {
		return NextResponse.json({ error: (error as Error).message }, { status: 404 });
	}
}
