// Edge middleware enforcing admin session cookie presence on protected /admin/* routes.
// PRD Ref: A01, A04, §19.1; Design Ref: §15.1

import { NextResponse, type NextRequest } from 'next/server';
import { sanitizeNextPath } from '@/lib/ui/safe-redirect';

const ADMIN_SESSION_COOKIE_NAME = 'alurruang_admin_session';

export function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (
    pathname === '/admin/login' ||
    pathname.startsWith('/admin/login/') ||
    pathname === '/admin/aktivasi' ||
    pathname.startsWith('/admin/aktivasi/')
  ) {
    return NextResponse.next();
  }

  const sessionCookie = request.cookies.get(ADMIN_SESSION_COOKIE_NAME)?.value;
  if (!sessionCookie || sessionCookie.trim().length === 0) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = '/admin/login';
    loginUrl.search = '';

    const safeNext = sanitizeNextPath(`${pathname}${search}`);
    if (safeNext && safeNext !== '/admin') {
      loginUrl.searchParams.set('next', safeNext);
    }

    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/admin/:path*'],
};
