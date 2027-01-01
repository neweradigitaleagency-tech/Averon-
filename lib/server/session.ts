import type { SupabaseClient, User } from '@supabase/supabase-js';
import { createClient as createServerSupabaseClient } from '@/lib/supabase/server';
import { toApiError } from '@/lib/server/http';

/**
 * Verified-session actor resolution (P1 identity boundary).
 * The actor is ALWAYS derived from the Supabase Auth session cookie via
 * getUser() (server-verified JWT) — never from client-supplied ids.
 * Demo mode (ALLOW_DEMO_ACTOR=true, local/trusted envs only) is the sole
 * fallback and is off by default in every deployment that does not opt in.
 */
export interface SessionActor {
  id: string;
  name: string;
  role: string;
  email: string | null;
  authUserId: string;
}

export function demoModeEnabled(): boolean {
  return process.env.ALLOW_DEMO_ACTOR === 'true';
}

export async function getSessionUser(): Promise<User | null> {
  try {
    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase.auth.getUser();
    if (error) return null;
    return data.user ?? null;
  } catch {
    return null;
  }
}

/**
 * Resolve the verified session user to an app_members row, linking/creating
 * the member on first login (link_member_for_auth_user RPC, migration P1).
 * Returns null when there is no session.
 */
export async function resolveSessionActor(db: SupabaseClient): Promise<SessionActor | null> {
  const user = await getSessionUser();
  if (!user) return null;
  const metadata = (user.user_metadata ?? {}) as Record<string, unknown>;
  const fullName =
    typeof metadata.full_name === 'string'
      ? metadata.full_name
      : typeof metadata.name === 'string'
        ? metadata.name
        : null;
  const { data: rpcMemberId, error } = await db.rpc('link_member_for_auth_user', {
    p_auth_user_id: user.id,
    p_email: user.email ?? null,
    p_full_name: fullName,
  });
  let memberId = rpcMemberId as string | null;
  if (error) {
    if (error.code === '23505') {
      const { data: byAuth } = await db
        .from('app_members')
        .select('id')
        .eq('auth_user_id', user.id)
        .maybeSingle();
      if (byAuth?.id) {
        memberId = String(byAuth.id);
      } else if (user.email) {
        const { data: byEmail } = await db
          .from('app_members')
          .select('id')
          .ilike('email', user.email)
          .maybeSingle();
        if (byEmail?.id) {
          memberId = String(byEmail.id);
        }
      }
    }
    if (!memberId) throw toApiError(error);
  }
  const { data: member, error: memberError } = await db
    .from('app_members')
    .select('*')
    .eq('id', memberId as string)
    .maybeSingle();
  if (memberError) throw toApiError(memberError);
  if (!member) return null;
  const row = member as Record<string, unknown>;
  return {
    id: String(row.id),
    name: String(row.full_name ?? user.email ?? 'Member'),
    role: String(row.role ?? 'staff'),
    email: (row.email as string | null) ?? user.email ?? null,
    authUserId: user.id,
  };
}
