import { NextRequest, NextResponse } from 'next/server';

type RouteContext = {
  params: Promise<{ path: string[] }>;
};

export function buildPlatformApiUrl(path: string[], search: string): string {
  const configured = process.env.OSIRIS_API_URL || 'http://localhost:8000';
  let parsed: URL;
  try {
    parsed = new URL(configured);
  } catch {
    throw new Error(
      'OSIRIS_API_URL must use HTTP and host api, localhost, or 127.0.0.1',
    );
  }
  const allowedHosts = new Set(['api', 'localhost', '127.0.0.1']);
  if (
    parsed.protocol !== 'http:' ||
    !allowedHosts.has(parsed.hostname) ||
    parsed.username !== '' ||
    parsed.password !== ''
  ) {
    throw new Error(
      'OSIRIS_API_URL must use HTTP and host api, localhost, or 127.0.0.1',
    );
  }
  const base = configured.replace(/\/+$/, '');
  const suffix = path.map((segment) => encodeURIComponent(segment)).join('/');
  return `${base}/${suffix}${search}`;
}

async function proxy(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  const { path } = await context.params;
  const headers = new Headers(request.headers);
  headers.delete('host');
  headers.delete('content-length');

  const response = await fetch(buildPlatformApiUrl(path, request.nextUrl.search), {
    method: request.method,
    headers,
    body: request.method === 'GET' || request.method === 'HEAD' ? undefined : await request.arrayBuffer(),
    cache: 'no-store',
  });

  return new NextResponse(response.body, {
    status: response.status,
    headers: response.headers,
  });
}

export async function GET(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  return proxy(request, context);
}

export async function POST(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  return proxy(request, context);
}
