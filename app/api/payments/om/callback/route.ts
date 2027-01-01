import { NextRequest, NextResponse } from 'next/server';
import { getServiceClient } from '@/lib/supabase/service';
import { badRequest, notFound, reqEnum, reqString, toApiError } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

/**
 * POST /api/payments/om/callback {reference, status: 'Completed'|'Failed'}
 * Orange Money provider callback seam: finds the pending order by provider
 * reference and confirms/fails its payment through the same transactional RPCs
 * the cashier UI uses. Signature verification must be added with the real
 * provider credentials (not available in this pass — cashier-confirmed
 * references via /api/ops remain the operational path until then).
 */
export async function POST(req: NextRequest) {
  // P0 containment (PUBLIC_PLATFORM_AUDIT §5): provider signature verification
  // does not exist yet, so this endpoint is DISABLED unless explicitly enabled
  // in a trusted environment. Cashier-confirmed references via /api/ops remain
  // the operational path. Re-enable only with signature verification (P6).
  if (process.env.OM_CALLBACK_ENABLED !== 'true') {
    return NextResponse.json(
      { error: 'Orange Money callback disabled (provider signature verification not configured)' },
      { status: 503 },
    );
  }
  let body: { reference?: unknown; status?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'invalid JSON' }, { status: 400 });
  }
  try {
    const reference = reqString(body.reference, 'reference', 120);
    const status = reqEnum(body.status, ['Completed', 'Failed'], 'status');
    const db = getServiceClient();
    const { data: order, error } = await db
      .from('orders')
      .select('id,cashier_id,payment_status')
      .eq('om_reference', reference)
      .in('payment_status', ['Pending', 'Failed'])
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw toApiError(error);
    if (!order) throw notFound('no pending order for this reference');

    const rpcName = status === 'Completed' ? 'confirm_payment' : 'fail_payment';
    const args =
      status === 'Completed'
        ? { p_actor_id: order.cashier_id, p_order_id: order.id, p_method: 'Orange Money', p_reference: reference }
        : { p_actor_id: order.cashier_id, p_order_id: order.id, p_reason: 'provider callback: failed' };
    const { error: rpcError } = await db.rpc(rpcName, args);
    if (rpcError) throw toApiError(rpcError);
    return NextResponse.json({ ok: true, orderId: order.id, status });
  } catch (err) {
    const apiErr = err instanceof Error && 'status' in err ? toApiError(err) : badRequest('invalid callback');
    console.error('[api/payments/om/callback]', apiErr.message);
    return NextResponse.json({ error: apiErr.message }, { status: apiErr.status });
  }
}
