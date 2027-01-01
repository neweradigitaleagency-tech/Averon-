import { NextRequest, NextResponse } from 'next/server';
import { getServiceClient } from '@/lib/supabase/service';
import { resolveSessionActor, demoModeEnabled } from '@/lib/server/session';
import { badRequest, forbidden, reqString, reqUuid, toApiError } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

const ALLOWED_MIME = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/svg+xml']);

/**
 * POST /api/uploads {actorId, fileName, mimeType, dataBase64, maxMb?}
 * Server-side upload gate replacing client-only FileReader checks (audit P2-3):
 * verifies the acting member exists, the declared type is an allowed image,
 * and the decoded size is within limits, then returns a data URL the client
 * stores through the normal entity operations (product/space/avatar images).
 */
export async function POST(req: NextRequest) {
  // P0 containment: identity is not yet session-verified (P1), so the upload
  // gate is opt-in per environment. Clients fall back to local data URLs.
  if (process.env.ALLOW_UPLOADS !== 'true') {
    return NextResponse.json({ error: 'Uploads disabled (set ALLOW_UPLOADS=true in trusted environments)' }, { status: 503 });
  }
  let body: { actorId?: unknown; fileName?: unknown; mimeType?: unknown; dataBase64?: unknown; maxMb?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'invalid JSON' }, { status: 400 });
  }
  try {
    const actorId = reqUuid(body.actorId, 'actorId');
    const mimeType = reqString(body.mimeType, 'mimeType', 60);
    if (!ALLOWED_MIME.has(mimeType)) throw badRequest(`unsupported mime type ${mimeType}`);
    const dataBase64 = reqString(body.dataBase64, 'dataBase64', 6_000_000);
    const maxMb = typeof body.maxMb === 'number' && body.maxMb > 0 && body.maxMb <= 10 ? body.maxMb : 2;
    const approxBytes = Math.floor((dataBase64.length * 3) / 4);
    if (approxBytes > maxMb * 1024 * 1024) throw badRequest(`file exceeds ${maxMb}MB limit`);

    const db = getServiceClient();
    // P1: verified session actor wins; body actorId is demo-mode only.
    const sessionActor = await resolveSessionActor(db);
    if (!sessionActor) {
      if (!demoModeEnabled()) throw forbidden('unauthorized: verified session required');
      const { data: member, error } = await db
        .from('app_members')
        .select('id,account_status')
        .eq('id', actorId)
        .maybeSingle();
      if (error) throw toApiError(error);
      if (!member || (member as { account_status: string }).account_status === 'Suspended') {
        throw forbidden('unknown or suspended member');
      }
    }
    return NextResponse.json({ dataUrl: `data:${mimeType};base64,${dataBase64}` });
  } catch (err) {
    const apiErr = toApiError(err);
    return NextResponse.json({ error: apiErr.message }, { status: apiErr.status });
  }
}
