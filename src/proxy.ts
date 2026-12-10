import { NextRequest, NextResponse } from 'next/server';

// Auth pages (these show their own login/register UI)
const AUTH_PAGES = ['/login', '/register', '/forgot-password', '/reset-password'];

// Public API routes (no auth required)
const PUBLIC_API_PREFIXES = [
  '/api/auth/login',
  '/api/auth/register',
  '/api/auth/forgot-password',
  '/api/auth/reset-password',
  '/api/auth/session',
];

function isAuthPage(pathname: string): boolean {
  return AUTH_PAGES.some(
    (page) => pathname === page || pathname.startsWith(page + '/')
  );
}

function isPublicApi(pathname: string): boolean {
  return PUBLIC_API_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const sessionCookie = request.cookies.get('facturapro_session')?.value;

  // Only versioned, unguessable CGV content is public. Owner endpoints
  // (/api/cgv/document/...) remain protected and validated by their handler.
  if (/^\/cgv\/[0-9a-f-]{36}\/?$/i.test(pathname) ||
      /^\/api\/cgv\/[0-9a-f-]{36}\/pdf\/?$/i.test(pathname)) {
    return NextResponse.next();
  }

  // Public signing endpoints are restricted to high-entropy individual tokens.
  if (/^\/signature\/[a-f0-9]{64}\/?$/.test(pathname) ||
      /^\/api\/signature\/[a-f0-9]{64}(?:\/(?:pdf|receipt|cgv))?\/?$/.test(pathname)) {
    const response = NextResponse.next();
    response.headers.set('Referrer-Policy', 'no-referrer');
    response.headers.set('Cache-Control', 'private, no-store');
    response.headers.set('X-Robots-Tag', 'noindex, nofollow');
    return response;
  }

  // Public auth API routes: always pass through
  if (isPublicApi(pathname)) {
    return NextResponse.next();
  }

  // Protected API routes: require session cookie
  // (each route handler validates the session fully via getCurrentUser)
  if (pathname.startsWith('/api/')) {
    if (!sessionCookie) {
      return NextResponse.json(
        { error: 'Non authentifié' },
        { status: 401 }
      );
    }
    return NextResponse.next();
  }

  // Auth pages: if user has a cookie, redirect to app.
  // We intentionally avoid internal fetch validation here because
  // self-fetch from middleware can be unreliable on some edge/proxy setups.
  if (isAuthPage(pathname)) {
    if (sessionCookie) {
      return NextResponse.redirect(new URL('/', request.url));
    }
    return NextResponse.next();
  }

  // Protected pages: require session cookie.
  // Full validity is checked by API routes + client `fetchSession`.
  if (!sessionCookie) {
    return NextResponse.redirect(new URL('/login', request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon\\.ico|robots\\.txt|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
