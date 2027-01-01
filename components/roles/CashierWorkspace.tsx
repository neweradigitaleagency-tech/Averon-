'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  CreditCard,
  Lock,
  Minus,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  Search,
  ShoppingBag,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { useAveron } from '@/lib/averon-store';
import { AveronLogo } from '@/components/brand/AveronLogo';
import { formatDateTime, formatFCFA, formatNumber, formatShortTime } from '@/lib/format';
import { MetricCard } from '@/components/charts/MetricCard';
import { ChannelSplitBar } from '@/components/charts/ChannelSplitBar';
import {
  CashierCatalogView,
  ProductImageCardFrame,
} from '@/components/roles/CashierCatalogView';
import {
  OrderItem,
  OrderTransaction,
  PaymentMethod,
  ProductCategory,
} from '@/types/averon';
import { cn } from '@/lib/utils';
import { COPY } from '@/lib/i18n';
import { splitCartByBar } from '@/lib/checkout';

const CATEGORIES: ('All' | ProductCategory)[] = [
  'All',
  'Cocktails',
  'Beers & Cider',
  'Soft & Water',
  'Spirits & Bottles',
  'Snacks',
];

export function CashierWorkspace({
  activeTab,
  onNavigate,
}: {
  activeTab: string;
  onNavigate: (tab: string) => void;
}) {
  const {
    state,
    createOrder,
    retryOrderPayment,
    confirmOrderPayment,
    cancelOrder,
    requestOrderRefund,
    validateTicketPickup,
    openCashSession,
    recordCashMovement,
    closeCashSession,
    reportProductStock,
    locale,
  } = useAveron();
  const tx = COPY[locale].workspaces.cashier;

  // POS Cart & Controls
  const [selectedCat, setSelectedCat] = useState<'All' | ProductCategory>('All');
  const [posSearch, setPosSearch] = useState('');
  const [cart, setCart] = useState<OrderItem[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [discountAmount, setDiscountAmount] = useState<number>(0);
  const [discountReason, setDiscountReason] = useState('');
  const [omReference, setOmReference] = useState('');
  const [omRefsByOrder, setOmRefsByOrder] = useState<Record<string, string>>({});
  const [receiptModalOrder, setReceiptModalOrder] = useState<OrderTransaction | null>(null);

  // Stock anomaly modal
  const [anomalyProdId, setAnomalyProdId] = useState('');
  const [anomalyReason, setAnomalyReason] = useState('');

  // Transactions Filters
  const [txSearch, setTxSearch] = useState('');
  const [txMethodFilter, setTxMethodFilter] = useState<string>('All');
  const [txStatusFilter, setTxStatusFilter] = useState<string>('All');
  const [txDateFilter, setTxDateFilter] = useState<'all' | 'today'>('all');

  // Cash Register Forms
  const [initialFloatInput, setInitialFloatInput] = useState('20000');
  const [movType, setMovType] = useState<'in' | 'out'>('out');
  const [movAmount, setMovAmount] = useState('');
  const [movReason, setMovReason] = useState('');
  const [movAuth, setMovAuth] = useState('');
  const [countedCashInput, setCountedCashInput] = useState('');
  const [closeNotes, setCloseNotes] = useState('');

  const cashier =
    state.team.find((m) => m.id === state.activeMemberId && m.role === 'cashier') ||
    state.team.find((m) => m.role === 'cashier' && m.assignedEventId === state.activeEventId) ||
    state.team.find((m) => m.role === 'cashier') ||
    state.team[0];

  const myOrders = useMemo(
    () =>
      state.orders.filter(
        (o) => o.eventId === state.activeEventId && o.cashierId === cashier.id
      ),
    [state.orders, state.activeEventId, cashier.id]
  );

  const completedMyOrders = myOrders.filter((o) => o.paymentStatus === 'Completed');
  const shiftCollected = completedMyOrders.reduce((s, o) => s + o.total, 0);
  const validatedTickets = completedMyOrders.filter((o) => o.fulfillmentStatus === 'Picked Up').length;
  const pendingOrders = completedMyOrders.filter(
    (o) => o.fulfillmentStatus !== 'Picked Up'
  ).length;
  const readyForPickup = completedMyOrders.filter((o) => o.fulfillmentStatus === 'Ready');
  const paymentIssues = myOrders.filter(
    (o) => o.paymentStatus === 'Failed' || o.paymentStatus === 'Pending'
  );

  const cashTotal = completedMyOrders
    .filter((o) => o.paymentMethod === 'Cash')
    .reduce((s, o) => s + o.total, 0);
  const omTotal = completedMyOrders
    .filter((o) => o.paymentMethod === 'Orange Money')
    .reduce((s, o) => s + o.total, 0);
  const waveTotal = completedMyOrders
    .filter((o) => o.paymentMethod === 'Wave')
    .reduce((s, o) => s + o.total, 0);
  const mtnTotal = completedMyOrders
    .filter((o) => o.paymentMethod === 'MTN Money')
    .reduce((s, o) => s + o.total, 0);
  const openSession = state.cashSessions.find(
    (s) => s.status === 'open' && s.cashierId === cashier.id
  );
  const closedSessions = state.cashSessions.filter((s) => s.status === 'closed');

  const addToCart = (productId: string) => {
    const prod = state.products.find((p) => p.id === productId);
    if (!prod || prod.isOutOfStock || prod.stock <= 0) return;

    setCart((prev) => {
      const existing = prev.find((i) => i.productId === prod.id);
      if (existing) {
        if (existing.qty >= prod.stock) return prev;
        return prev.map((i) =>
          i.productId === prod.id ? { ...i, qty: i.qty + 1 } : i
        );
      }
      return [...prev, { productId: prod.id, name: prod.name, qty: 1, unitPrice: prod.price }];
    });
  };

  const updateCartQty = (productId: string, delta: number) => {
    const prod = state.products.find((p) => p.id === productId);
    setCart((prev) =>
      prev
        .map((i) => {
          if (i.productId !== productId) return i;
          const nextQty = i.qty + delta;
          if (prod && nextQty > prod.stock) return i;
          return { ...i, qty: nextQty };
        })
        .filter((i) => i.qty > 0)
    );
  };

  const cartSubtotal = cart.reduce((s, i) => s + i.unitPrice * i.qty, 0);
  const cartTotal = Math.max(0, cartSubtotal - discountAmount);

  const handleCheckout = () => {
    if (cart.length === 0) return;
    if (paymentMethod !== 'Cash' && !omReference.trim()) return;
    // One order (prep ticket) per bar: split the cart by product bar and
    // allocate the cart-level discount proportionally across groups.
    const groups = splitCartByBar(cart, state.products);
    let allocated = 0;
    const created: OrderTransaction[] = [];
    groups.forEach((group, idx) => {
      const groupSubtotal = group.items.reduce((s, i) => s + i.unitPrice * i.qty, 0);
      let share =
        idx === groups.length - 1
          ? discountAmount - allocated
          : Math.round((discountAmount * groupSubtotal) / Math.max(1, cartSubtotal));
      share = Math.min(Math.max(0, share), groupSubtotal);
      allocated += share;
      const order = createOrder({
        items: group.items,
        barId: group.barId,
        paymentMethod,
        discountAmount: share,
        discountReason: share > 0 ? discountReason || 'Authorized POS Discount' : undefined,
        omReference: paymentMethod !== 'Cash' ? omReference.trim() : undefined,
      });
      created.push(order);
      if (paymentMethod !== 'Cash') {
        confirmOrderPayment(order.clientOpId ?? order.id, paymentMethod, omReference.trim());
      }
    });
    setCart([]);
    setDiscountAmount(0);
    setDiscountReason('');
    setOmReference('');
    setReceiptModalOrder(created[0] ?? null);
  };

  // 1. CASHIER DASHBOARD
  if (activeTab === 'dashboard') {
    const splitSum = Math.max(1, cashTotal + omTotal + waveTotal + mtnTotal);
    const cashPct = Math.round((cashTotal / splitSum) * 100);
    const omPct = Math.round((omTotal / splitSum) * 100);
    const wavePct = Math.round((waveTotal / splitSum) * 100);
    const mtnPct = Math.round((mtnTotal / splitSum) * 100);

    return (
      <div className="space-y-4">
        {/* Top KPI Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <MetricCard
            index={0}
            title={tx.shiftCollected}
            value={formatFCFA(shiftCollected)}
            deltaText="+16%"
            trend="up"
            subtitle={tx.cashierSubtitle(cashier.name)}
          />
          <MetricCard
            index={1}
            title={tx.transactionsMetric}
            value={formatNumber(myOrders.length)}
            deltaText={tx.paidCount(completedMyOrders.length)}
            trend="up"
            subtitle={tx.personalShiftCount}
          />
          <MetricCard
            index={2}
            title={tx.validatedTickets}
            value={formatNumber(validatedTickets)}
            deltaText={tx.pickedUpDelta}
            trend="up"
            subtitle={tx.confirmedAtPickup}
          />
          <MetricCard
            index={3}
            title={tx.pendingOrders}
            value={formatNumber(pendingOrders)}
            deltaText={readyForPickup.length > 0 ? tx.readyCount(readyForPickup.length) : tx.inPrep}
            trend="neutral"
            subtitle={tx.autoSyncedBar}
          />
          <MetricCard
            index={4}
            title={tx.cashRegisterMetric}
            value={openSession ? tx.open : tx.closed}
            deltaText={openSession ? formatFCFA(openSession.theoreticalBalance) : tx.locked}
            trend={openSession ? 'up' : 'down'}
            subtitle={openSession ? tx.theoreticalDrawerBalance : tx.openRegisterToTrack}
            onClick={() => onNavigate('cash_register')}
          />
        </div>

        {/* Quick Actions Strip */}
        <section className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {tx.quickActions}
            </span>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => onNavigate('pos')}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                <ShoppingBag className="h-4 w-4" /> {tx.newSalePos}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (readyForPickup[0]) validateTicketPickup(readyForPickup[0].id);
                  else onNavigate('transactions');
                }}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                {tx.validateTicket(readyForPickup.length > 0 ? readyForPickup[0].ticketCode : undefined)}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('transactions')}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <CreditCard className="h-4 w-4" /> {tx.viewTransactions}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('cash_register')}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <Wallet className="h-4 w-4" /> {tx.accessCashRegister}
              </button>
            </div>
          </div>
        </section>

        {/* Payment Split + Alerts + Recent Activity */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          <div className="lg:col-span-5">
            <ChannelSplitBar
              title={tx.paymentBreakdownTitle}
              summaryMetrics={[
                { label: tx.cashCollected, value: formatFCFA(cashTotal) },
                { label: 'Orange Money', value: formatFCFA(omTotal) },
                { label: 'Wave', value: formatFCFA(waveTotal) },
                { label: 'MTN Money', value: formatFCFA(mtnTotal) },
                { label: tx.avgTicket, value: formatFCFA(completedMyOrders.length ? shiftCollected / completedMyOrders.length : 0) },
              ]}
              channels={[
                {
                  label: 'Cash',
                  valueLabel: `${cashPct}%`,
                  sharePercent: cashPct,
                  colorClass: 'bg-emerald-500',
                },
                {
                  label: 'Orange Money',
                  valueLabel: `${omPct}%`,
                  sharePercent: omPct,
                  colorClass: 'bg-amber-400',
                },
                {
                  label: 'Wave',
                  valueLabel: `${wavePct}%`,
                  sharePercent: wavePct,
                  colorClass: 'bg-sky-500',
                },
                {
                  label: 'MTN Money',
                  valueLabel: `${mtnPct}%`,
                  sharePercent: mtnPct,
                  colorClass: 'bg-yellow-400',
                },
              ]}
            />
          </div>

          {/* Alerts Section: Failed Payments & Uncollected Ready Orders */}
          <section className="lg:col-span-7 rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                {tx.shiftAlertsTitle}
              </h2>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {tx.activeCount(paymentIssues.length + readyForPickup.length)}
              </span>
            </div>

            <div className="mt-4 space-y-2.5">
              {readyForPickup.map((o) => (
                <div
                  key={o.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs dark:border-emerald-900/60 dark:bg-emerald-950/30"
                >
                  <div>
                    <span className="font-mono font-bold text-emerald-800 dark:text-emerald-300">
                      {tx.readyForPickupText(o.ticketCode)}
                    </span>
                    <span className="mx-2 text-slate-400">·</span>
                    <span className="text-slate-700 dark:text-slate-300">
                      {o.barName} ({o.items.map((i) => `${i.qty}x ${i.name}`).join(', ')})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => validateTicketPickup(o.id)}
                    className="min-h-[44px] rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-500"
                  >
                    {tx.confirmPickup}
                  </button>
                </div>
              ))}

              {paymentIssues.map((o) => (
                <div
                  key={o.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-xs dark:border-rose-900/60 dark:bg-rose-950/30"
                >
                  <div className="flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 text-rose-600 dark:text-rose-400 shrink-0" />
                    <div>
                      <span className="font-mono font-semibold text-rose-800 dark:text-rose-300">
                        {o.reference} ({o.paymentStatus})
                      </span>
                      <span className="mx-2 text-slate-400">·</span>
                      <span className="text-slate-700 dark:text-slate-300">
                        {o.paymentMethod} · {formatFCFA(o.total)}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => retryOrderPayment(o.id, 'Cash')}
                      className="min-h-[44px] rounded-lg bg-slate-900 px-3 py-1 text-xs font-semibold text-white dark:bg-emerald-600"
                    >
                      {tx.payCash}
                    </button>
                    <span className="inline-flex items-center gap-1.5">
                      <input
                        type="text"
                        aria-label={`${o.paymentMethod} reference`}
                        placeholder={`${o.paymentMethod} ref`}
                        value={omRefsByOrder[o.id] ?? ''}
                        onChange={(e) => setOmRefsByOrder((prev) => ({ ...prev, [o.id]: e.target.value }))}
                        className="min-h-[44px] w-28 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      />
                      <button
                        type="button"
                        disabled={!(omRefsByOrder[o.id] ?? '').trim()}
                        onClick={() => confirmOrderPayment(o.id, o.paymentMethod, (omRefsByOrder[o.id] ?? '').trim())}
                        className="min-h-[44px] rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-800 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      >
                        {tx.retryOM}
                      </button>
                    </span>
                  </div>
                </div>
              ))}

              {readyForPickup.length === 0 && paymentIssues.length === 0 && (
                <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  {tx.noPaymentErrors}
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Recent Activity Table */}
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            {tx.recentActivityTitle}
          </h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-slate-400 dark:border-slate-800">
                  <th className="pb-2.5 font-medium">{tx.colTicketRef}</th>
                  <th className="pb-2.5 font-medium">{tx.colItems}</th>
                  <th className="pb-2.5 font-medium">{tx.colBarStatus}</th>
                  <th className="pb-2.5 font-medium">{tx.colPayment}</th>
                  <th className="pb-2.5 font-medium text-right">{tx.colAmount}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {myOrders.slice(0, 6).map((o) => (
                  <tr key={o.id}>
                    <td className="py-2.5 font-mono font-semibold text-slate-900 dark:text-white">
                      {o.ticketCode} · {o.reference}
                    </td>
                    <td className="py-2.5 text-slate-600 dark:text-slate-300 truncate max-w-[240px]">
                      {o.items.map((i) => `${i.qty}x ${i.name}`).join(', ')}
                    </td>
                    <td className="py-2.5 font-semibold text-emerald-600 dark:text-emerald-400">
                      {o.fulfillmentStatus}
                    </td>
                    <td className="py-2.5 text-slate-600 dark:text-slate-300">
                      {o.paymentMethod} ({o.paymentStatus})
                    </td>
                    <td className="py-2.5 text-right font-semibold tabular-nums text-slate-900 dark:text-white">
                      {formatFCFA(o.total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    );
  }

  // 2. POINT OF SALE (POS)
  if (activeTab === 'pos') {
    const filteredProducts = state.products.filter((p) => {
      const catOk = selectedCat === 'All' || p.category === selectedCat;
      const searchOk =
        !posSearch.trim() || p.name.toLowerCase().includes(posSearch.toLowerCase());
      return catOk && searchOk;
    });

    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Product Catalog */}
        <div className="lg:col-span-8 space-y-4">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search drinks, bottles, snacks..."
                  value={posSearch}
                  onChange={(e) => setPosSearch(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <button
                type="button"
                onClick={() => setAnomalyProdId(state.products[0]?.id || '')}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
              >
                <AlertCircle className="h-3.5 w-3.5" /> Report Stock Anomaly
              </button>
            </div>

            {/* Category Segmented Tabs */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCat(cat)}
                  className={cn(
                    'min-h-[44px] rounded-xl px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors',
                    selectedCat === cat
                      ? 'bg-slate-900 text-white dark:bg-emerald-600'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                  )}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Product Grid with Full-Bleed Photos & High-Contrast Scrims */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredProducts.map((p) => {
              const barName = state.bars.find((b) => b.id === p.barId)?.name || 'Bar';
              const inCartQty = cart.find((c) => c.productId === p.id)?.qty || 0;
              const disabled = p.isOutOfStock || p.stock <= 0;

              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => addToCart(p.id)}
                  className={cn(
                    'group relative rounded-2xl border text-left shadow-sm transition-all duration-200 focus-visible:outline-none',
                    disabled
                      ? 'cursor-not-allowed border-slate-200/60 opacity-80 dark:border-slate-800'
                      : 'border-slate-200/80 hover:border-emerald-500 hover:shadow-lg active:scale-[0.98] dark:border-slate-800 dark:hover:border-emerald-500/80'
                  )}
                >
                  <ProductImageCardFrame
                    name={p.name}
                    category={p.category}
                    barName={barName}
                    price={p.price}
                    stock={p.stock}
                    lowStockThreshold={p.lowStockThreshold}
                    isOutOfStock={p.isOutOfStock}
                    imageUrl={p.imageUrl}
                    inCartQty={inCartQty}
                    actionBadge={
                      !disabled ? (
                        <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-emerald-500/90 text-white shadow-md backdrop-blur-sm transition-transform duration-150 group-hover:scale-105">
                          <Plus className="h-4 w-4" />
                        </span>
                      ) : undefined
                    }
                  />
                </button>
              );
            })}
          </div>
        </div>

        {/* Cart & Payment Checkout Panel */}
        <aside className="lg:col-span-4 rounded-2xl border border-slate-200/80 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sticky top-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Current Order
              </h2>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Next: <strong className="font-semibold text-slate-700 dark:text-slate-200">Ticket {state.nextTicketNumber || 1}</strong> · {cashier.name}
              </p>
            </div>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={() => setCart([])}
                className="text-xs font-medium text-rose-600 hover:underline dark:text-rose-400"
              >
                Clear
              </button>
            )}
          </div>

          {cart.length === 0 ? (
            <div className="my-8 rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              Tap products on the left to build a customer order. Confirmed payments automatically
              dispatch to the bar queue.
            </div>
          ) : (
            <div className="mt-4 space-y-2.5 max-h-64 overflow-y-auto pr-1">
              {cart.map((item) => (
                <div
                  key={item.productId}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 p-2.5 text-xs dark:border-slate-800"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-slate-900 dark:text-white truncate">
                      {item.name}
                    </div>
                    <div className="text-[11px] text-slate-500 tabular-nums">
                      {formatFCFA(item.unitPrice)} each
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => updateCartQty(item.productId, -1)}
                      aria-label={`Decrease ${item.name}`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="w-6 text-center font-semibold tabular-nums">{item.qty}</span>
                    <button
                      type="button"
                      onClick={() => updateCartQty(item.productId, 1)}
                      aria-label={`Increase ${item.name}`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => updateCartQty(item.productId, -item.qty)}
                      aria-label={`Remove ${item.name}`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Discount & Payment Mode */}
          <div className="mt-4 space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Authorized Discount
                </label>
                <select
                  value={discountAmount}
                  onChange={(e) => setDiscountAmount(Number(e.target.value))}
                  className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value={0}>No Discount (0 F)</option>
                  <option value={Math.round(cartSubtotal * 0.1)}>VIP 10% Off</option>
                  <option value={2000}>Staff Voucher (-2 000 F)</option>
                  <option value={5000}>Promo (-5 000 F)</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Discount Note
                </label>
                <input
                  type="text"
                  placeholder="Optional reason"
                  value={discountReason}
                  onChange={(e) => setDiscountReason(e.target.value)}
                  className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
            </div>

            <div>
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Payment Method
              </div>
              <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {(['Cash', 'Orange Money', 'Wave', 'MTN Money'] as PaymentMethod[]).map((method) => (
                  <button
                    key={method}
                    type="button"
                    onClick={() => setPaymentMethod(method)}
                    className={cn(
                      'min-h-[44px] rounded-xl border px-2 text-xs font-semibold transition-colors',
                      paymentMethod === method
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                    )}
                  >
                    {method}
                  </button>
                ))}
              </div>
            </div>

            {paymentMethod !== 'Cash' && (
              <div>
                <label className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {paymentMethod} reference (required to confirm)
                </label>
                <input
                  type="text"
                  placeholder="e.g. OM-2026-XXXXXXXX"
                  value={omReference}
                  onChange={(e) => setOmReference(e.target.value)}
                  className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
            )}

            <div className="space-y-1 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
              <div className="flex justify-between text-slate-500 dark:text-slate-400">
                <span>Subtotal</span>
                <span className="tabular-nums">{formatFCFA(cartSubtotal)}</span>
              </div>
              {discountAmount > 0 && (
                <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                  <span>Discount</span>
                  <span className="tabular-nums">-{formatFCFA(discountAmount)}</span>
                </div>
              )}
              <div className="flex justify-between pt-1 text-base font-bold text-slate-900 dark:text-white">
                <span>Total Due</span>
                <span className="tabular-nums">{formatFCFA(cartTotal)}</span>
              </div>
            </div>

            <button
              type="button"
              disabled={cart.length === 0 || (paymentMethod !== 'Cash' && !omReference.trim())}
              onClick={handleCheckout}
              className="min-h-[46px] w-full rounded-xl bg-slate-900 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-40 dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              Confirm Payment & Send to Bar
            </button>
          </div>
        </aside>

        {/* Stock Anomaly Modal */}
        {anomalyProdId && (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
          >
            <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Signal Stock Anomaly
                </h3>
                <button
                  type="button"
                  onClick={() => setAnomalyProdId('')}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-4 space-y-3">
                <select
                  value={anomalyProdId}
                  onChange={(e) => setAnomalyProdId(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  {state.products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} (Current: {p.stock})
                    </option>
                  ))}
                </select>
                <textarea
                  rows={3}
                  placeholder="Describe discrepancy (e.g. shelf empty despite system showing 8 units)..."
                  value={anomalyReason}
                  onChange={(e) => setAnomalyReason(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => {
                    const p = state.products.find((pr) => pr.id === anomalyProdId);
                    if (!p) return;
                    reportProductStock(
                      p.id,
                      p.stock,
                      anomalyReason.trim() || 'Cashier flagged physical discrepancy',
                      'anomaly'
                    );
                    setAnomalyProdId('');
                    setAnomalyReason('');
                  }}
                  className="min-h-[44px] w-full rounded-xl bg-amber-600 text-xs font-semibold text-white hover:bg-amber-500"
                >
                  Send Anomaly Alert to Manager & Bar
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Receipt Modal */}
        {receiptModalOrder && (
          <ReceiptModal
            order={receiptModalOrder}
            onClose={() => setReceiptModalOrder(null)}
          />
        )}
      </div>
    );
  }

  // 3. PRODUCT CATALOG (Add / Edit sellable items with photos)
  if (activeTab === 'catalog') {
    return <CashierCatalogView />;
  }

  // 4. TRANSACTIONS
  if (activeTab === 'transactions') {
    const filtered = myOrders.filter((o) => {
      const q = txSearch.toLowerCase().trim();
      const matchQ =
        !q ||
        o.reference.toLowerCase().includes(q) ||
        o.ticketCode.toLowerCase().includes(q);
      const matchMethod = txMethodFilter === 'All' || o.paymentMethod === txMethodFilter;
      const matchStatus = txStatusFilter === 'All' || o.paymentStatus === txStatusFilter;
      const matchDate =
        txDateFilter === 'all' ||
        new Date(o.createdAt).toDateString() === new Date().toDateString();
      return matchQ && matchMethod && matchStatus && matchDate;
    });

    return (
      <div className="space-y-4">
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Cashier Transaction History
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Validated sales cannot be altered directly. Refunds require Manager or Owner authorization.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Reference (TX-...)"
                  value={txSearch}
                  onChange={(e) => setTxSearch(e.target.value)}
                  className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <select
                value={txDateFilter}
                onChange={(e) => setTxDateFilter(e.target.value as 'all' | 'today')}
                className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="all">All Dates</option>
                <option value="today">Today&apos;s Shift</option>
              </select>
              <select
                value={txMethodFilter}
                onChange={(e) => setTxMethodFilter(e.target.value)}
                className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="All">All Methods</option>
                <option value="Cash">Cash</option>
                <option value="Orange Money">Orange Money</option>
                <option value="Wave">Wave</option>
                <option value="MTN Money">MTN Money</option>
              </select>
              <select
                value={txStatusFilter}
                onChange={(e) => setTxStatusFilter(e.target.value)}
                className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="All">All Statuses</option>
                <option value="Completed">Completed</option>
                <option value="Pending">Pending</option>
                <option value="Failed">Failed</option>
                <option value="Cancelled">Cancelled</option>
                <option value="Refunded">Refunded</option>
              </select>
            </div>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-slate-400 dark:border-slate-800">
                  <th className="pb-2.5 font-medium">Ref & Ticket</th>
                  <th className="pb-2.5 font-medium">Products</th>
                  <th className="pb-2.5 font-medium">Method</th>
                  <th className="pb-2.5 font-medium">Payment Status</th>
                  <th className="pb-2.5 font-medium">Bar Progress</th>
                  <th className="pb-2.5 font-medium text-right">Total</th>
                  <th className="pb-2.5 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((o) => (
                  <tr key={o.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3 pr-3 font-mono font-semibold text-slate-900 dark:text-white">
                      <div>{o.reference}</div>
                      <div className="text-[11px] text-slate-500">
                        {o.ticketCode} · {formatShortTime(o.createdAt)}
                      </div>
                    </td>
                    <td className="py-3 pr-3 text-slate-600 dark:text-slate-300 max-w-[220px]">
                      {o.items.map((i) => `${i.qty}x ${i.name}`).join(', ')}
                    </td>
                    <td className="py-3 pr-3">{o.paymentMethod}</td>
                    <td className="py-3 pr-3">
                      <span
                        className={cn(
                          'font-semibold',
                          o.paymentStatus === 'Completed' && 'text-emerald-600 dark:text-emerald-400',
                          o.paymentStatus === 'Pending' && 'text-amber-600 dark:text-amber-400',
                          o.paymentStatus === 'Failed' && 'text-rose-600 dark:text-rose-400',
                          (o.paymentStatus === 'Refunded' || o.paymentStatus === 'Cancelled') &&
                            'text-slate-500'
                        )}
                      >
                        {o.paymentStatus}
                      </span>
                    </td>
                    <td className="py-3 pr-3 font-medium text-slate-700 dark:text-slate-300">
                      {o.fulfillmentStatus}
                    </td>
                    <td className="py-3 px-2 text-right font-semibold tabular-nums">
                      {formatFCFA(o.total)}
                    </td>
                    <td className="py-3 pl-2 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setReceiptModalOrder(o)}
                          className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                        >
                          <Receipt className="h-3 w-3" /> Receipt
                        </button>
                        {o.paymentStatus === 'Completed' && !o.refundRequested && (
                          <button
                            type="button"
                            onClick={() => requestOrderRefund(o.id)}
                            className="min-h-[32px] rounded-lg border border-amber-200 px-2.5 py-1 text-[11px] font-medium text-amber-700 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-300"
                          >
                            Req. Refund
                          </button>
                        )}
                        {o.refundRequested && (
                          <span className="text-[11px] font-semibold text-amber-600">
                            Pending Approval
                          </span>
                        )}
                        {o.fulfillmentStatus !== 'Picked Up' &&
                          o.paymentStatus !== 'Cancelled' &&
                          o.paymentStatus !== 'Refunded' && (
                            <button
                              type="button"
                              onClick={() => cancelOrder(o.id, 'Cancelled at POS')}
                              className="min-h-[32px] rounded-lg border border-rose-200 px-2.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-300"
                            >
                              Cancel
                            </button>
                          )}
                        {(o.paymentStatus === 'Failed' || o.paymentStatus === 'Pending') && (
                          <button
                            type="button"
                            onClick={() => retryOrderPayment(o.id, 'Cash')}
                            className="min-h-[32px] rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white dark:bg-emerald-600"
                          >
                            <RefreshCw className="inline h-3 w-3 mr-1" /> Retry
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {receiptModalOrder && (
          <ReceiptModal
            order={receiptModalOrder}
            onClose={() => setReceiptModalOrder(null)}
          />
        )}
      </div>
    );
  }

  // 5. CASH REGISTER
  if (activeTab === 'cash_register') {
    if (!openSession) {
      return (
        <div className="mx-auto max-w-lg rounded-2xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
              <Wallet className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Open Cash Register Session
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Declare your initial cash float (Fonds initial) to start shift reconciliation.
              </p>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              openCashSession(Number(initialFloatInput) || 0);
            }}
            className="mt-5 space-y-4"
          >
            <div>
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Initial Cash Float (FCFA)
              </label>
              <input
                type="number"
                min={0}
                value={initialFloatInput}
                onChange={(e) => setInitialFloatInput(e.target.value)}
                required
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm font-semibold tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <button
              type="submit"
              className="min-h-[44px] w-full rounded-xl bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600"
            >
              Open Register Session
            </button>
          </form>
        </div>
      );
    }

    const countedNum = countedCashInput === '' ? null : Number(countedCashInput);
    const liveVariance =
      countedNum !== null ? countedNum - openSession.theoreticalBalance : null;

    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Theoretical Breakdown + Movements */}
        <div className="lg:col-span-7 space-y-5">
          <section className="rounded-2xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Active Cash Drawer Balance
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Opened {formatDateTime(openSession.openedAt)} · {openSession.cashierName}
                </p>
              </div>
              <span className="rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
                Session Open
              </span>
            </div>

            <div className="mt-5 divide-y divide-slate-100 rounded-xl border border-slate-100 dark:divide-slate-800 dark:border-slate-800 text-sm">
              <div className="flex justify-between px-4 py-3">
                <span className="text-slate-500 dark:text-slate-400">Initial Float (Fonds initial)</span>
                <span className="font-semibold tabular-nums">{formatFCFA(openSession.initialFloat)}</span>
              </div>
              <div className="flex justify-between px-4 py-3">
                <span className="text-slate-500 dark:text-slate-400">Cash Sales (Live POS)</span>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  +{formatFCFA(openSession.cashSales)}
                </span>
              </div>
              <div className="flex justify-between px-4 py-3">
                <span className="text-slate-500 dark:text-slate-400">Authorized Inflows</span>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  +{formatFCFA(openSession.inflows)}
                </span>
              </div>
              <div className="flex justify-between px-4 py-3">
                <span className="text-slate-500 dark:text-slate-400">Authorized Outflows</span>
                <span className="font-semibold text-rose-600 dark:text-rose-400 tabular-nums">
                  -{formatFCFA(openSession.outflows)}
                </span>
              </div>
              <div className="flex justify-between bg-slate-50 px-4 py-3.5 font-bold dark:bg-slate-800/70">
                <span>Theoretical Balance (Solde théorique)</span>
                <span className="tabular-nums text-slate-900 dark:text-white">
                  {formatFCFA(openSession.theoreticalBalance)}
                </span>
              </div>
            </div>
          </section>

          {/* Authorized Cash In/Out Form */}
          <section className="rounded-2xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Record Authorized Cash In / Out
            </h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const amt = Number(movAmount);
                if (!amt || amt <= 0) return;
                recordCashMovement(
                  movType,
                  amt,
                  movReason.trim() || 'Authorized shift cash adjustment',
                  movAuth
                );
                setMovAmount('');
                setMovReason('');
              }}
              className="mt-3 grid grid-cols-1 sm:grid-cols-4 gap-3"
            >
              <select
                value={movType}
                onChange={(e) => setMovType(e.target.value as 'in' | 'out')}
                className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="out">Cash Out (Sortie)</option>
                <option value="in">Cash In (Entrée)</option>
              </select>
              <input
                type="number"
                min={100}
                placeholder="Amount FCFA"
                value={movAmount}
                onChange={(e) => setMovAmount(e.target.value)}
                required
                className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
              <input
                type="text"
                placeholder="Reason (e.g. Ice courier)"
                value={movReason}
                onChange={(e) => setMovReason(e.target.value)}
                required
                className="min-h-[44px] sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
              <select
                aria-label="Authorized by (required for cash out)"
                value={movAuth}
                onChange={(e) => setMovAuth(e.target.value)}
                className="min-h-[44px] sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="">Authorized by (required for cash out)…</option>
                {state.team
                  .filter((m) => m.role === 'owner' || m.role === 'manager')
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.role})
                    </option>
                  ))}
              </select>
              <button
                type="submit"
                className="min-h-[44px] sm:col-span-2 rounded-xl bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600"
              >
                Record Movement
              </button>
            </form>

            {openSession.movements.length > 0 && (
              <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                {openSession.movements.map((m) => (
                  <div key={m.id} className="flex items-center justify-between py-2.5 text-xs">
                    <div className="flex items-center gap-2">
                      {m.type === 'in' ? (
                        <ArrowDownLeft className="h-3.5 w-3.5 text-emerald-500" />
                      ) : (
                        <ArrowUpRight className="h-3.5 w-3.5 text-rose-500" />
                      )}
                      <div>
                        <div className="font-medium text-slate-900 dark:text-white">{m.reason}</div>
                        <div className="text-[11px] text-slate-400">
                          Auth: {m.authorizedBy} · {formatShortTime(m.createdAt)}
                        </div>
                      </div>
                    </div>
                    <span
                      className={cn(
                        'font-semibold tabular-nums',
                        m.type === 'in'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      )}
                    >
                      {m.type === 'in' ? '+' : '-'}
                      {formatFCFA(m.amount)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Reconciliation & Close Drawer */}
        <section className="lg:col-span-5 rounded-2xl border border-slate-200/80 bg-white p-6 h-fit dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Cash Reconciliation & Shift Close
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Count physical bills & coins in the drawer. Any variance (Écart) is automatically logged
            to Manager & Owner reports.
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (countedNum === null) return;
              closeCashSession(countedNum, closeNotes.trim());
              setCountedCashInput('');
              setCloseNotes('');
            }}
            className="mt-5 space-y-4"
          >
            <div>
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Counted Cash in Drawer (Cash compté · FCFA)
              </label>
              <input
                type="number"
                min={0}
                placeholder={`Expected: ${openSession.theoreticalBalance}`}
                value={countedCashInput}
                onChange={(e) => setCountedCashInput(e.target.value)}
                required
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm font-bold tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            {liveVariance !== null && (
              <div
                className={cn(
                  'rounded-xl border p-3.5 text-xs',
                  liveVariance === 0
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                    : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
                )}
              >
                <div className="flex items-center justify-between font-semibold">
                  <span>Calculated Variance (Écart)</span>
                  <span className="tabular-nums text-sm">
                    {liveVariance > 0 ? '+' : ''}
                    {formatFCFA(liveVariance)}
                  </span>
                </div>
                <p className="mt-1 opacity-85">
                  {liveVariance === 0
                    ? 'Drawer matches theoretical balance.'
                    : 'Variance will be preserved in Manager operational audit.'}
                </p>
              </div>
            )}

            <textarea
              rows={3}
              placeholder="Reconciliation notes (optional)..."
              value={closeNotes}
              onChange={(e) => setCloseNotes(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />

            <button
              type="submit"
              className="min-h-[44px] w-full rounded-xl bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600"
            >
              Close Cash Session & Archive
            </button>
          </form>
        </section>
      </div>
    );
  }

  // 6. CASH HISTORY (Read-Only Immutable)
  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Closed Cash Sessions History
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Immutable audit archive. Closed sessions cannot be modified by cashiers.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
          <Lock className="h-3.5 w-3.5" /> Read-Only Ledger
        </span>
      </div>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-100 text-slate-400 dark:border-slate-800">
              <th className="pb-2.5 font-medium">Opened / Closed</th>
              <th className="pb-2.5 font-medium">Cashier</th>
              <th className="pb-2.5 font-medium text-right">Initial</th>
              <th className="pb-2.5 font-medium text-right">Cash Sales</th>
              <th className="pb-2.5 font-medium text-right">Outflows</th>
              <th className="pb-2.5 font-medium text-right">Theoretical</th>
              <th className="pb-2.5 font-medium text-right">Counted</th>
              <th className="pb-2.5 font-medium text-right">Variance</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {closedSessions.map((s) => (
              <tr key={s.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                <td className="py-3 pr-3">
                  <div className="font-medium text-slate-900 dark:text-white">
                    {formatDateTime(s.openedAt)}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Closed {s.closedAt ? formatDateTime(s.closedAt) : '—'}
                  </div>
                </td>
                <td className="py-3 pr-3 text-slate-700 dark:text-slate-300">{s.cashierName}</td>
                <td className="py-3 px-2 text-right tabular-nums">{formatFCFA(s.initialFloat)}</td>
                <td className="py-3 px-2 text-right tabular-nums text-emerald-600 dark:text-emerald-400">
                  {formatFCFA(s.cashSales)}
                </td>
                <td className="py-3 px-2 text-right tabular-nums text-rose-600 dark:text-rose-400">
                  {formatFCFA(s.outflows)}
                </td>
                <td className="py-3 px-2 text-right font-semibold tabular-nums">
                  {formatFCFA(s.theoreticalBalance)}
                </td>
                <td className="py-3 px-2 text-right font-semibold tabular-nums">
                  {formatFCFA(s.countedCash ?? 0)}
                </td>
                <td className="py-3 pl-2 text-right font-bold tabular-nums">
                  <span
                    className={cn(
                      (s.variance ?? 0) === 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    )}
                  >
                    {(s.variance ?? 0) > 0 ? '+' : ''}
                    {formatFCFA(s.variance ?? 0)}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function ReceiptModal({
  order: initialOrder,
  onClose,
}: {
  order: OrderTransaction;
  onClose: () => void;
}) {
  const { state } = useAveron();
  const order =
    state.orders.find((o) => o.id === initialOrder.id || o.clientOpId === initialOrder.clientOpId) ??
    initialOrder;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ticket-modal-heading"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <AveronLogo variant="full" className="mb-2 px-2 py-1" />
            <div className="text-[11px] font-semibold tracking-wider text-emerald-600 dark:text-emerald-400">
              {order.paymentStatus === 'Completed' ? 'Sent to Bar' : `Payment ${order.paymentStatus}`}
            </div>
            <h3
              id="ticket-modal-heading"
              className="mt-0.5 font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white"
            >
              {order.ticketCode}
            </h3>
            <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {order.reference} · {formatDateTime(order.createdAt)}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close ticket"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 border-y border-dashed border-slate-200 py-3 space-y-2 text-xs dark:border-slate-700">
          <div className="flex justify-between gap-2">
            <span className="text-slate-500 dark:text-slate-400">Cashier</span>
            <span className="font-bold text-slate-900 dark:text-white">{order.cashierName}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500 dark:text-slate-400">Pickup Bar</span>
            <span className="font-semibold text-slate-900 dark:text-white">{order.barName}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500 dark:text-slate-400">Payment</span>
            <span className="font-semibold text-slate-900 dark:text-white">
              {order.paymentMethod} · {order.paymentStatus}
            </span>
          </div>
        </div>

        <div className="mt-3 space-y-1.5 text-xs">
          {order.items.map((i) => (
            <div key={i.productId} className="flex justify-between gap-3">
              <span className="text-slate-700 dark:text-slate-300">
                <strong className="tabular-nums">{i.qty}x</strong> {i.name}
              </span>
              <span className="font-semibold tabular-nums text-slate-900 dark:text-white">
                {formatFCFA(i.unitPrice * i.qty)}
              </span>
            </div>
          ))}
          {order.discountAmount > 0 && (
            <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
              <span>Discount</span>
              <span className="tabular-nums">-{formatFCFA(order.discountAmount)}</span>
            </div>
          )}
          <div className="flex justify-between border-t border-slate-100 pt-2.5 text-base font-bold text-slate-900 dark:border-slate-800 dark:text-white">
            <span>Total Paid</span>
            <span className="tabular-nums">{formatFCFA(order.total)}</span>
          </div>
        </div>

        <div className="mt-5 flex gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="flex-1 inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          >
            <Printer className="h-3.5 w-3.5" /> Print Ticket
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 min-h-[44px] rounded-xl bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
