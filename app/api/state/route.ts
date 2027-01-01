import { NextRequest, NextResponse } from 'next/server';
import { getServiceClient, isSchemaMissingError } from '@/lib/supabase/service';
import { buildSnapshot } from '@/lib/server/snapshot';
import { resolveSessionActor, demoModeEnabled } from '@/lib/server/session';
import { isUuid, toApiError } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

/**
 * GET /api/state?actorId=&organizationId=&eventId=
 * P1 identity boundary: the actor is derived from the verified Supabase
 * session (never from query params). The legacy actorId path only works when
 * ALLOW_DEMO_ACTOR=true (local/trusted demo environments).
 * {ready:false} means the backend is not connected yet (migrations not applied
 * or env not configured) — the client then stays in honest local demo mode.
 */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const actorId = sp.get('actorId');
  const organizationId = sp.get('organizationId');
  const eventId = sp.get('eventId');
  for (const [name, v] of [['actorId', actorId], ['organizationId', organizationId], ['eventId', eventId]] as const) {
    if (v && !isUuid(v)) {
      return NextResponse.json({ ready: false, code: 'bad_request', error: `${name} must be a uuid` }, { status: 400 });
    }
  }
  try {
    const db = getServiceClient();
    const sessionActor = await resolveSessionActor(db);
    let payload;
    if (sessionActor) {
      payload = await buildSnapshot(db, { sessionActorId: sessionActor.id, organizationId, eventId });
    } else if (demoModeEnabled()) {
      payload = await buildSnapshot(db, { actorId, organizationId, eventId, demoMode: true });
    } else {
      return NextResponse.json(
        { ready: false, code: 'unauthorized', error: 'verified session required' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    return NextResponse.json(payload, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    if (isSchemaMissingError(err)) {
      return NextResponse.json(
        { ready: false, code: 'schema_missing', error: 'Database schema not applied (run supabase db push)' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    const apiErr = toApiError(err);
    if (apiErr.status < 500) {
      return NextResponse.json(
        { ready: false, code: apiErr.code, error: apiErr.message },
        { status: apiErr.status, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    console.error('[api/state]', err);
    return NextResponse.json(
      { ready: false, code: 'unavailable', error: 'State unavailable' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
