import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

/**
 * P1 session gate (defense in depth — API routes also verify the session
 * actor server-side). Protects data APIs and the /app workspace.
 * ALLOW_DEMO_ACTOR=true (local/trusted envs only) bypasses for demo flows.
 * Public paths (marketing/auth pages, /auth/callback, /api/health, OM callback)
 * are not matched; OAuth returns carrying ?code= are passed through so the
 * client can exchange them (see app/auth/callback/route.ts).
 */
export async function middleware(req: NextRequest) {
  if (process.env.ALLOW_DEMO_ACTOR === 'true') return NextResponse.next();

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return NextResponse.next();

  let res = NextResponse.next({ request: req });
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return req.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => req.cookies.set(name, value));
        res = NextResponse.next({ request: req });
        cookiesToSet.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
      },
    },
  });
  // OAuth/email return flows land on /app carrying ?code= or ?token_hash=:
  // never redirect those away (it would strip the credential). The client
  // exchanges the code, then the session cookie gates subsequent requests.
  if (
    req.nextUrl.pathname.startsWith('/app') &&
    (req.nextUrl.searchParams.has('code') || req.nextUrl.searchParams.has('token_hash'))
  ) {
    return res;
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    // Page routes redirect to login (preserving destination); APIs answer 401 JSON.
    if (req.nextUrl.pathname.startsWith('/app')) {
      const url = req.nextUrl.clone();
      url.pathname = '/login';
      url.search = '';
      url.searchParams.set('next', req.nextUrl.pathname);
      return NextResponse.redirect(url);
    }
    return NextResponse.json({ error: 'unauthorized: verified session required' }, { status: 401 });
  }
  return res;
}

export const config = {
  matcher: ['/api/state', '/api/ops', '/api/uploads', '/app', '/app/:path*'],
};
