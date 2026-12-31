'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Flame,
  PackageMinus,
  Play,
  SlidersHorizontal,
  Wine,
} from 'lucide-react';
import { useAveron } from '@/lib/averon-store';
import { formatDateTime, formatElapsed } from '@/lib/format';
import { getDefaultProductImage } from '@/lib/product-images';
import { COPY } from '@/lib/i18n';
import { cn } from '@/lib/utils';

// Strict separation: Bartender workspace NEVER shows selling prices, revenue totals, or financial KPIs.
export function BartenderWorkspace({ activeTab }: { activeTab: string }) {
  const {
    state,
    acceptOrder,
    startOrderPrep,
    markOrderReady,
    reportProductStock,
    locale,
  } = useAveron();
  const t = COPY[locale].workspaces.bartender;

  const [selectedBarId, setSelectedBarId] = useState<string>('all');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [adjustProductId, setAdjustProductId] = useState<string>('');
  const [adjustQty, setAdjustQty] = useState<string>('');
  const [adjustReason, setAdjustReason] = useState<string>('');

  // Real-time 1s timer for order preparation SLA tracking
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const actor = state.team.find((m) => m.id === state.activeMemberId) ?? state.team.find((m) => m.role === 'bartender');
  const assignedBarId = actor?.role === 'bartender' ? actor.assignedBarId : undefined;
  const visibleBars = assignedBarId
    ? state.bars.filter((b) => b.id === assignedBarId)
    : state.bars.filter((b) => b.eventId === state.activeEventId);
  const effectiveBarId = assignedBarId ?? selectedBarId;
  const visibleProducts = state.products.filter((p) => visibleBars.some((b) => b.id === p.barId));

  const barOrders = useMemo(
    () =>
      state.orders.filter(
        (o) =>
          o.eventId === state.activeEventId &&
          o.paymentStatus === 'Completed' &&
          (effectiveBarId === 'all' || o.barId === effectiveBarId)
      ),
    [state.orders, state.activeEventId, effectiveBarId]
  );

  const pendingQueue = barOrders.filter((o) => o.fulfillmentStatus === 'Pending');
  const acceptedQueue = barOrders.filter((o) => o.fulfillmentStatus === 'Accepted');
  const preparingQueue = barOrders.filter((o) => o.fulfillmentStatus === 'Preparing');
  const readyQueue = barOrders.filter((o) => o.fulfillmentStatus === 'Ready');
  const completedHistory = barOrders.filter(
    (o) => o.fulfillmentStatus === 'Ready' || o.fulfillmentStatus === 'Picked Up'
  );

  if (activeTab === 'queue') {
    return (
      <div className="space-y-4">
        {/* Bar Station Filter + Live Queue Summary (No Financial Data) */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center gap-1.5">
            {!assignedBarId && (
              <button
                type="button"
                onClick={() => setSelectedBarId('all')}
                className={cn(
                  'min-h-[44px] rounded-xl px-3.5 text-xs font-semibold transition-colors',
                  selectedBarId === 'all'
                    ? 'bg-slate-900 text-white dark:bg-emerald-600'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                )}
              >
                {t.allAssignedBars}
              </button>
            )}
            {visibleBars.map((bar) => (
              <button
                key={bar.id}
                type="button"
                onClick={() => setSelectedBarId(bar.id)}
                className={cn(
                  'min-h-[44px] rounded-xl px-3.5 text-xs font-semibold transition-colors',
                  selectedBarId === bar.id
                    ? 'bg-slate-900 text-white dark:bg-emerald-600'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                )}
              >
                {bar.name}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            <span>
              {t.incoming}: <strong className="text-slate-900 dark:text-white">{pendingQueue.length}</strong>
            </span>
            <span>
              {t.preparing}:{' '}
              <strong className="text-amber-600 dark:text-amber-400">
                {acceptedQueue.length + preparingQueue.length}
              </strong>
            </span>
            <span>
              {t.ready}: <strong className="text-emerald-600 dark:text-emerald-400">{readyQueue.length}</strong>
            </span>
          </div>
        </div>

        {/* 4-Stage Real-Time Bar Fulfillment Columns */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
          {/* Column 1: Incoming Pending */}
          <QueueColumn
            title={t.incomingOrders}
            count={pendingQueue.length}
            accentClass="text-sky-600 dark:text-sky-400"
            emptyText={t.waitingTickets}
          >
            {pendingQueue.map((o) => (
              <div
                key={o.id}
                className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4 space-y-3 dark:border-slate-800 dark:bg-slate-800/50"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                    {o.ticketCode}
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                    <Clock className="h-3.5 w-3.5" />
                    {formatElapsed(o.createdAt, nowMs)}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">{o.barName}</div>
                <ul className="space-y-1 text-xs font-medium text-slate-800 dark:text-slate-200">
                  {o.items.map((item) => (
                    <li key={item.productId} className="flex items-center gap-2.5">
                      <ProductThumb productId={item.productId} name={item.name} />
                      <span className="min-w-0 flex-1 truncate">{item.name}</span>
                      <span className="font-mono font-bold tabular-nums">x{item.qty}</span>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() => acceptOrder(o.id)}
                  className="min-h-[44px] w-full rounded-xl bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600"
                >
                  {t.acceptOrder}
                </button>
              </div>
            ))}
          </QueueColumn>

          {/* Column 2: Accepted */}
          <QueueColumn
            title={t.accepted}
            count={acceptedQueue.length}
            accentClass="text-indigo-600 dark:text-indigo-400"
            emptyText={t.noAccepted}
          >
            {acceptedQueue.map((o) => (
              <div
                key={o.id}
                className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4 space-y-3 dark:border-slate-800 dark:bg-slate-800/50"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                    {o.ticketCode}
                  </span>
                  <span className="text-xs font-semibold text-slate-500 tabular-nums">
                    {formatElapsed(o.createdAt, nowMs)}
                  </span>
                </div>
                <ul className="space-y-1 text-xs font-medium text-slate-800 dark:text-slate-200">
                  {o.items.map((item) => (
                    <li key={item.productId} className="flex items-center gap-2.5">
                      <ProductThumb productId={item.productId} name={item.name} />
                      <span className="min-w-0 flex-1 truncate">{item.name}</span>
                      <span className="font-mono font-bold tabular-nums">x{item.qty}</span>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() => startOrderPrep(o.id)}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 text-xs font-semibold text-white hover:bg-indigo-500"
                >
                  <Play className="h-3.5 w-3.5" /> {t.startPreparation}
                </button>
              </div>
            ))}
          </QueueColumn>

          {/* Column 3: Preparing */}
          <QueueColumn
            title={t.preparingNow}
            count={preparingQueue.length}
            accentClass="text-amber-600 dark:text-amber-400"
            emptyText={t.stationClear}
          >
            {preparingQueue.map((o) => (
              <div
                key={o.id}
                className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 space-y-3 dark:border-amber-900/60 dark:bg-amber-950/20"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                    {o.ticketCode}
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-400 tabular-nums">
                    <Flame className="h-3.5 w-3.5" />
                    {formatElapsed(o.createdAt, nowMs)}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {t.bartenderPrefix(o.bartenderName || t.assigned)}
                </div>
                <ul className="space-y-1 text-xs font-medium text-slate-800 dark:text-slate-200">
                  {o.items.map((item) => (
                    <li key={item.productId} className="flex items-center gap-2.5">
                      <ProductThumb productId={item.productId} name={item.name} />
                      <span className="min-w-0 flex-1 truncate">{item.name}</span>
                      <span className="font-mono font-bold tabular-nums">x{item.qty}</span>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() => markOrderReady(o.id)}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 text-xs font-semibold text-white hover:bg-emerald-500"
                >
                  <CheckCircle2 className="h-4 w-4" /> {t.markOrderReady}
                </button>
              </div>
            ))}
          </QueueColumn>

          {/* Column 4: Ready for Pickup */}
          <QueueColumn
            title={t.readyAtCounter}
            count={readyQueue.length}
            accentClass="text-emerald-600 dark:text-emerald-400"
            emptyText={t.noDrinksWaiting}
          >
            {readyQueue.map((o) => (
              <div
                key={o.id}
                className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-2 dark:border-emerald-900/60 dark:bg-emerald-950/20"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-sm font-bold text-emerald-800 dark:text-emerald-300">
                    {o.ticketCode}
                  </span>
                  <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                    {t.cashierStaffNotified}
                  </span>
                </div>
                <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-300">
                  {o.items.map((item) => (
                    <li key={item.productId} className="flex items-center gap-2.5">
                      <ProductThumb productId={item.productId} name={item.name} />
                      <span className="min-w-0 flex-1 truncate">{item.name}</span>
                      <span className="font-mono font-bold tabular-nums">x{item.qty}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </QueueColumn>
        </div>
      </div>
    );
  }

  // BAR STOCK & RUPTURE MANAGEMENT (Zero prices shown)
  if (activeTab === 'stock') {
    const filteredProducts = visibleProducts.filter(
      (p) => effectiveBarId === 'all' || p.barId === effectiveBarId
    );

    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-8 rounded-2xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                {t.inventoryTitle}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.inventoryDesc}
              </p>
            </div>
            <select
              value={effectiveBarId}
              onChange={(e) => setSelectedBarId(e.target.value)}
              className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              {!assignedBarId && <option value="all">{t.allBars}</option>}
              {visibleBars.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
            {filteredProducts.map((p) => {
              const barName = state.bars.find((b) => b.id === p.barId)?.name;
              return (
                <div
                  key={p.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3.5 text-xs"
                >
                  <div className="flex items-center gap-3">
                    <ProductThumb
                      productId={p.id}
                      name={p.name}
                      size="lg"
                      disabled={p.isOutOfStock || p.stock === 0}
                    />
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">{p.name}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {p.category} · {barName}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <span
                      className={cn(
                        'font-bold tabular-nums',
                        p.isOutOfStock || p.stock === 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : p.stock <= p.lowStockThreshold
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                      )}
                    >
                      {p.isOutOfStock || p.stock === 0 ? t.ruptureZero : t.availableCount(p.stock)}
                    </span>

                    <button
                      type="button"
                      onClick={() => {
                        setAdjustProductId(p.id);
                        setAdjustQty(String(p.stock));
                        setAdjustReason('');
                      }}
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-slate-200 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" /> {t.adjustQty}
                    </button>

                    {!p.isOutOfStock && (
                      <button
                        type="button"
                        onClick={() =>
                          reportProductStock(
                            p.id,
                            0,
                            t.ruptureReason,
                            'rupture'
                          )
                        }
                        className="inline-flex min-h-[44px] items-center gap-1 rounded-xl bg-rose-600 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-500"
                      >
                        <PackageMinus className="h-3.5 w-3.5" /> {t.signalRupture}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <div className="lg:col-span-4 space-y-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!adjustProductId) return;
              reportProductStock(
                adjustProductId,
                Math.max(0, Number(adjustQty) || 0),
                adjustReason.trim() || t.adjustmentDefaultReason,
                'adjustment'
              );
              setAdjustProductId('');
              setAdjustQty('');
              setAdjustReason('');
            }}
            className="rounded-2xl border border-slate-200/80 bg-white p-6 space-y-3 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <AlertTriangle className="h-4 w-4 text-amber-500" />
              <span>{t.declareTitle}</span>
            </div>
            <select
              value={adjustProductId}
              onChange={(e) => setAdjustProductId(e.target.value)}
              required
              className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <option value="">{t.selectProduct}</option>
              {visibleProducts.map((p) => (
                <option key={p.id} value={p.id}>
                  {t.systemStock(p.name, p.stock)}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={0}
              placeholder={t.actualQtyPlaceholder}
              value={adjustQty}
              onChange={(e) => setAdjustQty(e.target.value)}
              required
              className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <textarea
              rows={2}
              placeholder={t.reasonPlaceholder}
              value={adjustReason}
              onChange={(e) => setAdjustReason(e.target.value)}
              required
              className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <button
              type="submit"
              className="min-h-[44px] w-full rounded-xl bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600"
            >
              {t.submitProposal}
            </button>
          </form>

          <section className="rounded-2xl border border-slate-200/80 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {t.recentProposals}
            </h3>
            <div className="mt-3 space-y-2.5 text-xs">
              {state.stockAdjustments.slice(0, 5).map((a) => (
                <div key={a.id} className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium text-slate-900 dark:text-white truncate">
                      {a.productName} ({a.currentQty} → {a.proposedQty})
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">{a.reason}</div>
                  </div>
                  <span className="font-semibold text-amber-600 dark:text-amber-400 shrink-0">
                    {a.status}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    );
  }

  // PREPARED ORDERS HISTORY (No financials)
  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center gap-2">
        <Wine className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
          {t.historyTitle}
        </h2>
      </div>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-100 text-slate-400 dark:border-slate-800">
              <th className="pb-2.5 font-medium">{t.colTicket}</th>
              <th className="pb-2.5 font-medium">{t.colBarStation}</th>
              <th className="pb-2.5 font-medium">{t.colItems}</th>
              <th className="pb-2.5 font-medium">{t.colPreparedBy}</th>
              <th className="pb-2.5 font-medium">{t.colStatus}</th>
              <th className="pb-2.5 font-medium text-right">{t.colCompletedAt}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {completedHistory.map((o) => (
              <tr key={o.id}>
                <td className="py-3 font-mono font-semibold text-slate-900 dark:text-white">
                  {o.ticketCode}
                </td>
                <td className="py-3 text-slate-600 dark:text-slate-300">{o.barName}</td>
                <td className="py-3 text-slate-800 dark:text-slate-200">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {o.items.map((i) => (
                      <ProductThumb key={i.productId} productId={i.productId} name={i.name} size="sm" />
                    ))}
                    <span>{o.items.map((i) => `${i.qty}x ${i.name}`).join(', ')}</span>
                  </div>
                </td>
                <td className="py-3 text-slate-600 dark:text-slate-300">
                  {o.bartenderName || t.barTeam}
                </td>
                <td className="py-3 font-semibold text-emerald-600 dark:text-emerald-400">
                  {o.fulfillmentStatus === 'Picked Up' ? t.statusPickedUp : t.statusReady}
                </td>
                <td className="py-3 text-right tabular-nums text-slate-500">
                  {formatDateTime(o.readyAt || o.createdAt)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function ProductThumb({
  productId,
  name,
  size = 'md',
  disabled = false,
}: {
  productId: string;
  name: string;
  size?: 'sm' | 'md' | 'lg';
  disabled?: boolean;
}) {
  const { state } = useAveron();
  const [imgFailed, setImgFailed] = useState(false);
  const product = state.products.find((p) => p.id === productId);
  const src = product?.imageUrl || getDefaultProductImage(productId, product?.category);
  const sizeClass = size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-12 w-12' : 'h-11 w-11';

  if (imgFailed) {
    return (
      <div
        aria-hidden="true"
        className={cn(
          sizeClass,
          'shrink-0 rounded-lg bg-gradient-to-br from-slate-700 to-emerald-950 ring-1 ring-black/5',
          disabled && 'opacity-70'
        )}
      />
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      aria-hidden="true"
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => setImgFailed(true)}
      className={cn(
        sizeClass,
        'shrink-0 rounded-lg object-cover ring-1 ring-black/5',
        disabled && 'grayscale opacity-70'
      )}
    />
  );
}

function QueueColumn({
  title,
  count,
  accentClass,
  emptyText,
  children,
}: {
  title: string;
  count: number;
  accentClass: string;
  emptyText: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">{title}</h2>
        <span className={cn('font-mono text-xs font-bold tabular-nums', accentClass)}>
          {count}
        </span>
      </div>
      <div className="mt-3 space-y-3">
        {count === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-400 dark:border-slate-800">
            {emptyText}
          </div>
        ) : (
          children
        )}
      </div>
    </section>
  );
}
