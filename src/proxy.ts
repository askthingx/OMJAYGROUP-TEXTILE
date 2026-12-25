import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE } from '@/lib/cookies';

/** Early redirect only. Every page and action verifies the session against the database. */
export function proxy(request: NextRequest) {
  if (request.cookies.has(SESSION_COOKIE) || request.nextUrl.pathname === '/login' || request.nextUrl.pathname === '/api/login-image' || request.nextUrl.pathname.startsWith('/api/legacy-import')) return NextResponse.next();
  return NextResponse.redirect(new URL('/login', request.url));
}

export const config = { matcher: ['/((?!_next/|manifest.webmanifest|service-worker.js|pwa/|apple-icon.png|icon.svg).*)'] };
