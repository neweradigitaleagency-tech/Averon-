import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Server-only Supabase client (service role bypasses RLS).
 * Import ONLY from route handlers under lib/server — never from client components.
 * SUPABASE_SECRET_KEY is the preferred credential; during local development the
 * publishable key also works when RLS policies permit (they do not for writes,
 * so production requires the secret key — see supabase/README.md).
 * In production (NODE_ENV=production) the publishable fallback is refused:
 * the server fails closed instead of silently running under-privileged.
 */
let cached: SupabaseClient | null = null;

export function getServiceClient(): SupabaseClient {
  if (cached) return cached;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!secretKey && process.env.NODE_ENV === 'production') {
    throw new Error('SUPABASE_SECRET_KEY is required in production (refusing publishable-key fallback)');
  }
  const key = secretKey || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error('Supabase not configured: NEXT_PUBLIC_SUPABASE_URL / key missing');
  }
  cached = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return cached;
}

export function isSchemaMissingError(err: unknown): boolean {
  const e = err as { code?: string; message?: string; status?: number } | null;
  if (!e) return false;
  const msg = `${e.code ?? ''} ${e.message ?? ''}`.toLowerCase();
  return (
    e.code === '42P01' ||
    e.code === 'PGRST205' ||
    e.code === 'PGRST202' ||
    e.status === 404 ||
    msg.includes('could not find the table') ||
    msg.includes('could not find the function') ||
    msg.includes('does not exist') ||
    msg.includes('schema cache')
  );
}
