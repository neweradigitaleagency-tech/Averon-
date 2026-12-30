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
import { cn } from '@/lib/utils';

// Strict separation: Bartender workspace NEVER shows selling prices, revenue totals, or financial KPIs.
export function BartenderWorkspace({ activeTab }: { activeTab: string }) {
  const {
    state,
    acceptOrder,
    startOrderPrep,
    markOrderReady,
    reportProductStock,
  } = useAveron();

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

  const barOrders = useMemo(
    () =>
      state.orders.filter(
        (o) =>
          o.eventId === state.activeEventId &&
          o.paymentStatus === 'Completed' &&
          (selectedBarId === 'all' || o.barId === selectedBarId)
      ),
    [state.orders, state.activeEventId, selectedBarId]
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
              All Assigned Bars
            </button>
            {state.bars.map((bar) => (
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
              Incoming: <strong className="text-slate-900 dark:text-white">{pendingQueue.length}</strong>
            </span>
            <span>
              Preparing:{' '}
              <strong className="text-amber-600 dark:text-amber-400">
                {acceptedQueue.length + preparingQueue.length}
              </strong>
            </span>
            <span>
              Ready: <strong className="text-emerald-600 dark:text-emerald-400">{readyQueue.length}</strong>
            </span>
          </div>
        </div>

        {/* 4-Stage Real-Time Bar Fulfillment Columns */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
          {/* Column 1: Incoming Pending */}
          <QueueColumn
            title="Incoming Orders"
            count={pendingQueue.length}
            accentClass="text-sky-600 dark:text-sky-400"
            emptyText="Waiting for new POS tickets..."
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
                    <li key={item.productId} className="flex items-center justify-between">
                      <span>{item.name}</span>
                      <span className="font-mono font-bold tabular-nums">x{item.qty}</span>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() => acceptOrder(o.id)}
                  className="min-h-[44px] w-full rounded-xl bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600"
                >
                  Accept Order
                </button>
              </div>
            ))}
          </QueueColumn>

          {/* Column 2: Accepted */}
          <QueueColumn
            title="Accepted"
            count={acceptedQueue.length}
            accentClass="text-indigo-600 dark:text-indigo-400"
            emptyText="No accepted tickets waiting."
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
                    <li key={item.productId} className="flex items-center justify-between">
                      <span>{item.name}</span>
                      <span className="font-mono font-bold tabular-nums">x{item.qty}</span>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() => startOrderPrep(o.id)}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 text-xs font-semibold text-white hover:bg-indigo-500"
                >
                  <Play className="h-3.5 w-3.5" /> Start Preparation
                </button>
              </div>
            ))}
          </QueueColumn>

          {/* Column 3: Preparing */}
          <QueueColumn
            title="Preparing Now"
            count={preparingQueue.length}
            accentClass="text-amber-600 dark:text-amber-400"
            emptyText="Station clear."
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
                  Bartender: {o.bartenderName || 'Assigned'}
                </div>
                <ul className="space-y-1 text-xs font-medium text-slate-800 dark:text-slate-200">
                  {o.items.map((item) => (
                    <li key={item.productId} className="flex items-center justify-between">
                      <span>{item.name}</span>
                      <span className="font-mono font-bold tabular-nums">x{item.qty}</span>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() => markOrderReady(o.id)}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 text-xs font-semibold text-white hover:bg-emerald-500"
                >
                  <CheckCircle2 className="h-4 w-4" /> Mark Order Ready
                </button>
              </div>
            ))}
          </QueueColumn>

          {/* Column 4: Ready for Pickup */}
          <QueueColumn
            title="Ready at Counter"
            count={readyQueue.length}
            accentClass="text-emerald-600 dark:text-emerald-400"
            emptyText="No drinks waiting for pickup."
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
                    Cashier & Staff Notified
                  </span>
                </div>
                <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-300">
                  {o.items.map((item) => (
                    <li key={item.productId} className="flex items-center justify-between">
                      <span>{item.name}</span>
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
    const filteredProducts = state.products.filter(
      (p) => selectedBarId === 'all' || p.barId === selectedBarId
    );

    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-8 rounded-2xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Bar Inventory & Rupture Controls
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Declare available quantities, signal immediate out-of-stock (rupture), or propose
                stock adjustments.
              </p>
            </div>
            <select
              value={selectedBarId}
              onChange={(e) => setSelectedBarId(e.target.value)}
              className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <option value="all">All Bars</option>
              {state.bars.map((b) => (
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
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">{p.name}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {p.category} · {barName}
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
                      {p.isOutOfStock || p.stock === 0 ? 'RUPTURE (0)' : `${p.stock} available`}
                    </span>

                    <button
                      type="button"
                      onClick={() => {
                        setAdjustProductId(p.id);
                        setAdjustQty(String(p.stock));
                        setAdjustReason('');
                      }}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-slate-200 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" /> Adjust Qty
                    </button>

                    {!p.isOutOfStock && (
                      <button
                        type="button"
                        onClick={() =>
                          reportProductStock(
                            p.id,
                            0,
                            'Bartender signaled immediate stock depletion',
                            'rupture'
                          )
                        }
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-xl bg-rose-600 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-500"
                      >
                        <PackageMinus className="h-3.5 w-3.5" /> Signal Rupture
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
                adjustReason.trim() || 'Bartender physical bar count declaration',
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
              <span>Declare Quantity / Adjustment</span>
            </div>
            <select
              value={adjustProductId}
              onChange={(e) => setAdjustProductId(e.target.value)}
              required
              className="w-full min-h-[42px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <option value="">Select product...</option>
              {state.products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} (System: {p.stock})
                </option>
              ))}
            </select>
            <input
              type="number"
              min={0}
              placeholder="Actual available quantity"
              value={adjustQty}
              onChange={(e) => setAdjustQty(e.target.value)}
              required
              className="w-full min-h-[42px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <textarea
              rows={2}
              placeholder="Reason (e.g. cold room restock, broken bottle)"
              value={adjustReason}
              onChange={(e) => setAdjustReason(e.target.value)}
              required
              className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <button
              type="submit"
              className="min-h-[42px] w-full rounded-xl bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600"
            >
              Submit Stock Proposal
            </button>
          </form>

          <section className="rounded-2xl border border-slate-200/80 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Recent Stock Proposals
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
          Prepared Orders History
        </h2>
      </div>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-100 text-slate-400 dark:border-slate-800">
              <th className="pb-2.5 font-medium">Ticket</th>
              <th className="pb-2.5 font-medium">Bar Station</th>
              <th className="pb-2.5 font-medium">Items Prepared</th>
              <th className="pb-2.5 font-medium">Prepared By</th>
              <th className="pb-2.5 font-medium">Status</th>
              <th className="pb-2.5 font-medium text-right">Completed At</th>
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
                  {o.items.map((i) => `${i.qty}x ${i.name}`).join(', ')}
                </td>
                <td className="py-3 text-slate-600 dark:text-slate-300">
                  {o.bartenderName || 'Bar Team'}
                </td>
                <td className="py-3 font-semibold text-emerald-600 dark:text-emerald-400">
                  {o.fulfillmentStatus}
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
