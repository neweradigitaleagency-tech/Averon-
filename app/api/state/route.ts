import { NextRequest, NextResponse } from 'next/server';
import { getServiceClient, isSchemaMissingError } from '@/lib/supabase/service';
import { buildSnapshot } from '@/lib/server/snapshot';
import { isUuid } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

/**
 * GET /api/state?actorId=&organizationId=&eventId=
 * Returns the full AveronState snapshot for the acting member's organization.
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
    const payload = await buildSnapshot(db, { actorId, organizationId, eventId });
    return NextResponse.json(payload, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    if (isSchemaMissingError(err)) {
      return NextResponse.json(
        { ready: false, code: 'schema_missing', error: 'Database schema not applied (run supabase db push)' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    console.error('[api/state]', err);
    return NextResponse.json(
      { ready: false, code: 'unavailable', error: 'State unavailable' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
