import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { jwtVerify } from 'jose';
import { isAdminAllowedOnHost, isAdminHost } from '@/lib/adminHost';

/**
 * Next.js Middleware — host separation, Edge JWT verification, and role protection
 *
 * Admin host (admin.example.com): serves only the admin panel, without "/admin"
 * in the address. "/users" is rendered by src/app/admin/users. "/login" is the same
 * sign-in page every account uses.
 *
 * Other hosts: admin pages are under /admin, unless ADMIN_HOSTS is set, in which
 * case they return 404 anywhere else.
 *
 * Full database-backed status, role, and idle-session checks also run inside
 * layout server components and API routes via getCurrentUser().
 */

/**
 * Links inside the admin panel are written without "/admin" (the admin site has none in its addresses).
 * Elsewhere, send those addresses to the admin page. Only names that no public page uses belong here.
 */
const ADMIN_ONLY_SECTIONS = ['/approvals', '/audit-logs', '/command', '/diary', '/enquiries', '/exam-monitor', '/feedback', '/finance', '/flashcards', '/forum', '/helpdesk', '/inventory', '/payroll', '/remarks', '/syllabus', '/meetings', '/staff', '/surveys', '/leave', '/library', '/monitoring', '/reports', '/payments', '/schedule', '/security', '/tuitions', '/users'];

const PROTECTED_PREFIXES = ['/super-admin', '/admin', '/student', '/teacher', '/parent'];

const ADMIN_ROLES = new Set([
  'SUPER_ADMIN',
  'ACADEMIC_ADMIN',
  'FINANCE_ADMIN',
  'CONTENT_EDITOR',
  'ADMISSION_COUNSELLOR',
]);
const TEACHER_ROLES = new Set(['TEACHER', 'MENTOR', 'ACADEMIC_ADMIN', 'SUPER_ADMIN']);

/** Pages an admin needs that are shared with the main site. */
const SHARED_ADMIN_HOST_PATHS = ['/forgot-password', '/reset-password'];

const SAFE_METHODS = ['GET', 'HEAD', 'OPTIONS'];

function getEdgeJwtSecret(): Uint8Array | null {
  const secret = process.env.JWT_SECRET;
  if (secret && secret.length >= 32) {
    return new TextEncoder().encode(secret);
  }
  if (process.env.NODE_ENV !== 'production') {
    return new TextEncoder().encode('gma-dev-fallback-secret-32chars!!');
  }
  return null;
}

async function verifyEdgeToken(token: string | undefined): Promise<{ userId: string; role: string } | null> {
  if (!token) return null;
  const secret = getEdgeJwtSecret();
  if (!secret) return null;
  try {
    const { payload } = await jwtVerify(token, secret);
    if (typeof payload.userId === 'string' && typeof payload.role === 'string') {
      return { userId: payload.userId, role: payload.role };
    }
    return null;
  } catch {
    return null;
  }
}

function getPortalHomeForRole(role: string): string {
  if (role === 'STUDENT') return '/student/dashboard';
  if (role === 'PARENT') return '/parent/dashboard';
  if (role === 'TEACHER' || role === 'MENTOR') return '/teacher/dashboard';
  if (role === 'SUPER_ADMIN') return '/super-admin/dashboard';
  if (ADMIN_ROLES.has(role)) return '/admin/dashboard';
  return '/login';
}

function isRoleAllowedForPath(pathname: string, role: string): boolean {
  if (isUnder(pathname, '/super-admin')) return role === 'SUPER_ADMIN';
  if (isUnder(pathname, '/admin')) return ADMIN_ROLES.has(role);
  if (isUnder(pathname, '/student')) return role === 'STUDENT';
  if (isUnder(pathname, '/parent')) return role === 'PARENT';
  if (isUnder(pathname, '/teacher')) return TEACHER_ROLES.has(role);
  return true;
}

/** CSRF defence: a state-changing API call carrying an Origin must come from this same host. */
function isCrossSiteWrite(request: NextRequest): boolean {
  if (SAFE_METHODS.includes(request.method)) return false;
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try {
    const host = (request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? '').toLowerCase();
    return new URL(origin).host.toLowerCase() !== host;
  } catch {
    return true;
  }
}

/** Optional IP allow-list for the admin site: ADMIN_ALLOWED_IPS="1.2.3.4,5.6.7.8". */
function isIpBlockedFromAdmin(request: NextRequest): boolean {
  const allowed = (process.env.ADMIN_ALLOWED_IPS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (allowed.length === 0) return false;
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || '';
  return !allowed.includes(ip);
}

function isUnder(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

function redirectTo(request: NextRequest, pathname: string) {
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  return NextResponse.redirect(url);
}

function rewriteTo(request: NextRequest, pathname: string) {
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  const response = NextResponse.rewrite(url);
  response.headers.set('X-Robots-Tag', 'noindex, nofollow');
  return response;
}

function redirectToLogin(request: NextRequest, clearCookie = false) {
  const { pathname } = request.nextUrl;
  const url = request.nextUrl.clone();
  url.pathname = '/login';
  url.search = '';
  if (pathname !== '/') url.searchParams.set('next', pathname);
  const response = NextResponse.redirect(url);
  if (clearCookie) {
    response.cookies.set('auth_token', '', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 0,
      path: '/',
    });
  }
  return response;
}

async function handleAdminHost(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (isIpBlockedFromAdmin(request)) {
    return new NextResponse('Forbidden', { status: 403 });
  }

  if (isUnder(pathname, '/api')) return NextResponse.next();
  if (SHARED_ADMIN_HOST_PATHS.includes(pathname)) return NextResponse.next();

  if (pathname === '/super-admin/dashboard') return redirectTo(request, '/dashboard');

  // Keep "/admin" out of the address bar.
  if (isUnder(pathname, '/admin')) {
    return redirectTo(request, pathname.slice('/admin'.length) || '/');
  }
  if (pathname === '/login') return NextResponse.next();

  const token = request.cookies.get('auth_token')?.value;
  if (!token) return redirectToLogin(request);

  const decoded = await verifyEdgeToken(token);
  if (getEdgeJwtSecret()) {
    if (!decoded) return redirectToLogin(request, true);
    if (!ADMIN_ROLES.has(decoded.role)) return redirectToLogin(request, true);
  }

  return rewriteTo(request, pathname === '/' ? '/admin' : `/admin${pathname}`);
}

async function handlePublicHost(request: NextRequest, host: string | null) {
  const { pathname } = request.nextUrl;
  const adminAllowed = isAdminAllowedOnHost(host);

  if (!adminAllowed) {
    if (isUnder(pathname, '/api/admin')) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }
    if (isUnder(pathname, '/admin') || isUnder(pathname, '/super-admin')) {
      // No page exists at this path, so the normal "not found" page is shown.
      return rewriteTo(request, '/_not-available');
    }
  }

  // "/courses" alone is the admin list; "/courses/<name>" is a public course page.
  if (adminAllowed && (pathname === '/courses' || ADMIN_ONLY_SECTIONS.some((section) => isUnder(pathname, section)))) {
    return redirectTo(request, `/admin${pathname}`);
  }

  const isProtected = PROTECTED_PREFIXES.some((prefix) => isUnder(pathname, prefix));
  if (!isProtected) {
    return NextResponse.next();
  }

  const token = request.cookies.get('auth_token')?.value;
  if (!token) {
    return redirectToLogin(request);
  }

  const decoded = await verifyEdgeToken(token);
  if (getEdgeJwtSecret()) {
    if (!decoded) {
      return redirectToLogin(request, true);
    }
    if (!isRoleAllowedForPath(pathname, decoded.role)) {
      return redirectTo(request, getPortalHomeForRole(decoded.role));
    }
  }

  // The Super Admin's dashboard is the admin dashboard under its own address.
  return pathname === '/super-admin/dashboard' ? rewriteTo(request, '/admin/dashboard') : NextResponse.next();
}

export async function middleware(request: NextRequest) {
  if (isUnder(request.nextUrl.pathname, '/api') && isCrossSiteWrite(request)) {
    return NextResponse.json({ error: 'Cross-site request blocked' }, { status: 403 });
  }
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  return isAdminHost(host)
    ? handleAdminHost(request)
    : handlePublicHost(request, host);
}

export const config = {
  // Every page and API route; skips Next.js internals and files with an extension.
  matcher: ['/((?!_next/|.*\\.[\\w]+$).*)', '/api/:path*'],
};
