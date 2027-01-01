import { NextResponse, type NextRequest } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/**
 * OAuth / email-link callback (auth regression fix).
 *
 * Google sign-in returns here with ?code=... (PKCE). Exchanging the code
 * server-side BEFORE any middleware-guarded page loads is essential: redirecting
 * an unauthenticated /app request to /login strips the code and strands the
 * user on the login page after a successful Google sign-in.
 * Also handles token_hash email links (confirmation/recovery) when present.
 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const code = searchParams.get('code');
  const tokenHash = searchParams.get('token_hash');
  const type = searchParams.get('type') as EmailOtpType | null;
  const nextParam = searchParams.get('next');
  const dest =
    nextParam && nextParam.startsWith('/') && !nextParam.startsWith('//') ? nextParam : '/app';

  const supabase = await createClient();

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(new URL(dest, req.url));
    }
  } else if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    if (!error) {
      return NextResponse.redirect(new URL(dest, req.url));
    }
  }

  const failure = new URL('/login', req.url);
  failure.searchParams.set('error', 'auth_callback_failed');
  return NextResponse.redirect(failure);
}
