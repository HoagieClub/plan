import { NextResponse } from 'next/server';

import { auth0 } from '@/lib/auth0';
import { encodePathSegments } from '@/utils/proxyPath';
import { proxyRequest } from '@/utils/proxyResponse';

import type { NextRequest, RequestInit } from 'next/dist/server/web/spec-extension/request';

async function handler(request: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
	// Next hands over decoded segments: encode them again, or a calendar name with ? # % /
	// would break the backend URL
	const path = encodePathSegments((await params).path);

	const fetchReq: RequestInit = {
		method: request.method,
		headers: {},
	};

	// Check if this is a file upload
	const contentType = request.headers.get('content-type');
	const isMultipart = contentType?.includes('multipart/form-data');

	if (request.method !== 'GET') {
		if (isMultipart) {
			// For file uploads, preserve FormData
			fetchReq.body = await request.formData();
		} else {
			// For JSON requests, convert to text and set content-type
			fetchReq.body = await request.text();
			fetchReq.headers['Content-Type'] = 'application/json';
			fetchReq.headers['Accept'] = 'application/json';
		}
	}

	try {
		// TODO: Does this need to be called in the middleware too?
		const accessToken = await auth0.getAccessToken();

		fetchReq.headers = {
			...fetchReq.headers,
			Authorization: `Bearer ${accessToken.token}`,
		};
	} catch (error: unknown) {
		return NextResponse.json({ error: (error as Error).message }, { status: 401 });
	}

	const searchParams = request.nextUrl.searchParams.toString();
	const backendUrl = `${process.env.BACKEND}/${path}/${searchParams ? `?${searchParams}` : ''}`;

	return await proxyRequest(backendUrl, fetchReq);
}

// Delegate all http requests to the handler
export const GET = handler;
export const POST = handler;
export const PUT = handler;
export const DELETE = handler;
