import { NextRequest, NextResponse } from 'next/server';
import { getServiceClient, isSchemaMissingError } from '@/lib/supabase/service';
import { dispatchOperation, type ClientOp } from '@/lib/server/ops';
import { resolveSessionActor, demoModeEnabled } from '@/lib/server/session';
import { ApiError, isUuid, toApiError } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

/**
 * POST /api/ops {ops: ClientOp[]}
 * Executes client operations sequentially against the database.
 * Idempotency: every op carries a client-generated uuid; the
 * client_operations table deduplicates retries (offline outbox replays),
 * scoped to the acting member in session mode.
 * P1 identity boundary: the actor comes from the verified Supabase session;
 * the body actorId is legacy demo input only (ALLOW_DEMO_ACTOR=true).
 */
export async function POST(req: NextRequest) {
  let body: { ops?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'invalid JSON' }, { status: 400 });
  }
  const ops = Array.isArray(body.ops) ? (body.ops as ClientOp[]) : null;
  if (!ops || ops.length === 0 || ops.length > 50) {
    return NextResponse.json({ error: 'ops must be a non-empty array (max 50)' }, { status: 400 });
  }

  let db;
  try {
    db = getServiceClient();
  } catch {
    return NextResponse.json({ ready: false, code: 'not_configured' }, { status: 503 });
  }

  // P1: verified-session actor (null in demo mode). Schema errors surface as 503 below.
  let sessionActor = null;
  try {
    sessionActor = await resolveSessionActor(db);
  } catch (err) {
    if (isSchemaMissingError(err)) {
      return NextResponse.json(
        { ready: false, code: 'schema_missing', error: 'Database schema not applied (run supabase db push)' },
        { status: 503 },
      );
    }
    throw err;
  }
  if (!sessionActor && !demoModeEnabled()) {
    return NextResponse.json({ error: 'unauthorized: verified session required' }, { status: 401 });
  }

  // Pre-migration (legacy blueprint or empty project): fail fast so the client
  // keeps operations queued instead of surfacing per-op errors.
  const probe = await db.from('app_members').select('id').limit(1);
  if (probe.error) {
    if (isSchemaMissingError(probe.error)) {
      return NextResponse.json(
        { ready: false, code: 'schema_missing', error: 'Database schema not applied (run supabase db push)' },
        { status: 503 },
      );
    }
    return NextResponse.json({ ready: false, code: 'unavailable' }, { status: 503 });
  }

  const results: { id: string; ok: boolean; status?: number; error?: string; result?: unknown }[] = [];
  for (const op of ops) {
    const opId = typeof op?.id === 'string' ? op.id : '';
    try {
      if (!isUuid(opId)) throw new ApiError(400, 'op.id must be a uuid', 'bad_request');
      if (typeof op.type !== 'string' || !op.type) throw new ApiError(400, 'op.type is required', 'bad_request');

      const { data: seen } = await db.from('client_operations').select('result,actor_id').eq('op_id', opId).maybeSingle();
      if (seen) {
        const seenActor = (seen as { actor_id?: string | null }).actor_id;
        if (sessionActor && seenActor && seenActor !== sessionActor.id) {
          results.push({ id: opId, ok: false, status: 403, error: 'operation belongs to another actor' });
        } else {
          results.push({ id: opId, ok: true, result: (seen as { result: unknown }).result });
        }
        continue;
      }
      const result = await dispatchOperation(db, op, sessionActor);
      await db.from('client_operations').insert({
        op_id: opId,
        actor_id: sessionActor?.id ?? (isUuid(op.actorId) ? op.actorId : null),
        type: op.type,
        result: result ?? {},
      });
      results.push({ id: opId, ok: true, result });
    } catch (err) {
      if (isSchemaMissingError(err)) {
        return NextResponse.json(
          { ready: false, code: 'schema_missing', error: 'Database schema not applied (run supabase db push)' },
          { status: 503 },
        );
      }
      const apiErr = toApiError(err);
      console.error(`[api/ops] ${op?.type ?? '?'} failed:`, apiErr.message);
      results.push({ id: opId, ok: false, status: apiErr.status, error: apiErr.message });
    }
  }
  return NextResponse.json({ results }, { headers: { 'Cache-Control': 'no-store' } });
}
