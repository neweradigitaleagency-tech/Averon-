'use client';

import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Lock,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  UserPlus,
  XCircle,
} from 'lucide-react';
import { useAveron } from '@/lib/averon-store';
import { formatDateTime, formatFCFA, formatNumber } from '@/lib/format';
import { MetricCard } from '@/components/charts/MetricCard';
import { SalesSplineChart } from '@/components/charts/SalesSplineChart';
import { ConversionBarsChart } from '@/components/charts/ConversionBarsChart';
import { ArcGaugeCard } from '@/components/charts/ArcGaugeCard';
import { ChannelSplitBar } from '@/components/charts/ChannelSplitBar';
import { StationPerformanceTable } from '@/components/shared/StationPerformanceTable';
import { VenueLayoutView } from '@/components/shared/VenueLayoutView';
import { ManagerTasksView } from '@/components/roles/ManagerTasksView';
import { TeamCommunicationView } from '@/components/shared/TeamCommunicationView';
import { IssuesReportsView } from '@/components/shared/IssuesReportsView';
import { DeepLinkTarget, ProductCategory, Role } from '@/types/averon';
import { cn } from '@/lib/utils';
import { COPY } from '@/lib/i18n';

export function OwnerWorkspace({
  activeTab,
  deepLink,
}: {
  activeTab: string;
  deepLink?: DeepLinkTarget | null;
}) {
  const {
    state,
    createInvitation,
    revokeInvitation,
    updateTeamMemberRole,
    removeTeamMember,
    addBarStation,
    upsertProduct,
    createEvent,
    activateEvent,
    proposeEventClosure,
    confirmEventClosure,
    reviewStockAdjustment,
    authorizeOrderRefund,
    locale,
  } = useAveron();
  const tx = COPY[locale].workspaces.owner;

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('All');

  // Forms state
  const [inviteEventId, setInviteEventId] = useState('');
  const [newMemberEmail, setNewMemberEmail] = useState('');
  const [newMemberRole, setNewMemberRole] = useState<Role>('cashier');


  const [newBarName, setNewBarName] = useState('');
  const [newBarZone, setNewBarZone] = useState('');
  const [newBarCap, setNewBarCap] = useState('120');

  const [newEvtName, setNewEvtName] = useState('');
  const [newEvtVenue, setNewEvtVenue] = useState('');
  const [newEvtTarget, setNewEvtTarget] = useState('3000000');

  const [prodName, setProdName] = useState('');
  const [prodCat, setProdCat] = useState<ProductCategory>('Cocktails');
  const [prodPrice, setProdPrice] = useState('5000');
  const [prodStock, setProdStock] = useState('40');
  const [prodBar, setProdBar] = useState(state.bars[0]?.id || '');

  const eventOrders = useMemo(
    () => state.orders.filter((o) => o.eventId === state.activeEventId),
    [state.orders, state.activeEventId]
  );

  const completedOrders = useMemo(
    () => eventOrders.filter((o) => o.paymentStatus === 'Completed'),
    [eventOrders]
  );

  const totalRevenue = useMemo(
    () => completedOrders.reduce((acc, o) => acc + o.total, 0),
    [completedOrders]
  );

  const unitsSold = useMemo(
    () => completedOrders.reduce((acc, o) => acc + o.items.reduce((s, i) => s + i.qty, 0), 0),
    [completedOrders]
  );

  const avgBasket = completedOrders.length > 0 ? totalRevenue / completedOrders.length : 0;
  const pickedUpCount = completedOrders.filter((o) => o.fulfillmentStatus === 'Picked Up').length;
  const preppedOrReadyCount = completedOrders.filter(
    (o) => o.fulfillmentStatus === 'Ready' || o.fulfillmentStatus === 'Picked Up'
  ).length;
  const acceptedOrMoreCount = completedOrders.filter(
    (o) => o.fulfillmentStatus !== 'Pending'
  ).length;

  const fulfillmentRate =
    completedOrders.length > 0 ? Math.round((pickedUpCount / completedOrders.length) * 100) : 0;

  const paymentMix = useMemo(() => {
    const cash = completedOrders
      .filter((o) => o.paymentMethod === 'Cash')
      .reduce((s, o) => s + o.total, 0);
    const om = completedOrders
      .filter((o) => o.paymentMethod === 'Orange Money')
      .reduce((s, o) => s + o.total, 0);
    const wave = completedOrders
      .filter((o) => o.paymentMethod === 'Wave')
      .reduce((s, o) => s + o.total, 0);
    const mtn = completedOrders
      .filter((o) => o.paymentMethod === 'MTN Money')
      .reduce((s, o) => s + o.total, 0);
    const discounts = completedOrders.reduce((s, o) => s + o.discountAmount, 0);
    const sum = Math.max(1, cash + om + wave + mtn);
    return {
      cash,
      om,
      wave,
      mtn,
      discounts,
      cashPct: Math.round((cash / sum) * 100),
      omPct: Math.round((om / sum) * 100),
      wavePct: Math.round((wave / sum) * 100),
      mtnPct: Math.round((mtn / sum) * 100),
    };
  }, [completedOrders]);

  const activeTeamCount = state.team.filter((m) => m.status === 'Active').length;
  const activeEvent = state.events.find((e) => e.id === state.activeEventId) || state.events[0];

  const barRows = useMemo(() => {
    return state.bars
      .filter((b) => b.eventId === state.activeEventId || state.bars.length <= 4)
      .map((bar) => {
        const bOrders = completedOrders.filter((o) => o.barId === bar.id);
        const rev = bOrders.reduce((s, o) => s + o.total, 0);
        return {
          id: bar.id,
          name: bar.name,
          ordersCount: bOrders.length,
          trend: (bOrders.length >= 2 ? 'up' : 'down') as 'up' | 'down',
          revenue: rev,
        };
      });
  }, [state.bars, state.activeEventId, completedOrders]);

  const handleExportCSV = () => {
    const cell = (v: string | number) => {
      const text = String(v ?? '');
      return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    };
    const headers = ['Reference', 'Ticket', 'Bar', 'Method', 'Status', 'Fulfillment', 'Subtotal_FCFA', 'Discount_FCFA', 'DiscountReason', 'Total_FCFA', 'Cashier', 'OMReference', 'RefundAuthorizer', 'SessionId', 'Items', 'CreatedAt'];
    const rows = eventOrders.map((o) =>
      [
        o.reference,
        o.ticketCode,
        o.barName,
        o.paymentMethod,
        o.paymentStatus,
        o.fulfillmentStatus,
        o.subtotal,
        o.discountAmount,
        o.discountReason ?? '',
        o.total,
        o.cashierName,
        o.omReference ?? '',
        o.refundAuthorizedBy ?? '',
        o.sessionId ?? '',
        o.items.map((i) => `${i.qty}x ${i.name} @ ${i.unitPrice}`).join('; '),
        o.createdAt,
      ].map(cell).join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `averon-report-${state.activeEventId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (activeTab === 'dashboard') {
    // hourlySeries is derived server-side from the same orders — never add it
    // on top of totalRevenue (that double-counted the dashboard).
    const seriesTotal = totalRevenue;
    const seriesOrders = eventOrders.length;

    return (
      <div className="space-y-4">
        {/* Closure Proposal Banner if Manager proposed closure */}
        {activeEvent?.status === 'Closure Proposed' && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/40">
            <div>
              <div className="text-sm font-semibold text-amber-950 dark:text-amber-200">
                {tx.closureProposedBy(activeEvent.proposedBy ?? '')}
              </div>
              <p className="text-xs text-amber-800 dark:text-amber-300">
                {tx.closureReadyNote}
              </p>
            </div>
            <button
              type="button"
              onClick={() => confirmEventClosure(activeEvent.id)}
              className="min-h-[44px] rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600"
            >
              {tx.confirmFinalClosure}
            </button>
          </div>
        )}

        {/* Top Row: 5 KPI Cards matching reference screenshot */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <MetricCard
            index={0}
            title={tx.liveShiftRevenue}
            value={formatFCFA(totalRevenue)}
            deltaText="+24%"
            trend="up"
            subtitle={tx.targetValue(formatFCFA(activeEvent?.targetRevenue || 0))}
          />
          <MetricCard
            index={1}
            title={tx.totalOrders}
            value={formatNumber(eventOrders.length)}
            deltaText="+14%"
            trend="up"
            subtitle={tx.ordersSubtitle(completedOrders.length, eventOrders.length - completedOrders.length)}
          />
          <MetricCard
            index={2}
            title={tx.avgBasket}
            value={formatFCFA(avgBasket)}
            deltaText="+8%"
            trend="up"
            subtitle={tx.acrossBars}
          />
          <MetricCard
            index={3}
            title={tx.unitsServed}
            value={formatNumber(unitsSold)}
            deltaText="+19%"
            trend="up"
            subtitle={tx.autoDeducted}
          />
          <MetricCard
            index={4}
            title={tx.fulfillmentRate}
            value={`${fulfillmentRate}%`}
            deltaText={fulfillmentRate >= 60 ? '+6%' : '-4%'}
            trend={fulfillmentRate >= 60 ? 'up' : 'down'}
            subtitle={tx.ticketsPickedUp(pickedUpCount)}
          />
        </div>

        {/* Middle Row: Dual Spline Chart + Segmented Bar Funnel */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          <div className="lg:col-span-7">
            <SalesSplineChart
              title={tx.salesVelocityTitle}
              subtitle={tx.salesVelocitySubtitle}
              primaryLabel={tx.grossSales}
              primaryValue={formatFCFA(seriesTotal)}
              primaryDelta="+18%"
              secondaryLabel={tx.totalOrders}
              secondaryValue={formatNumber(seriesOrders)}
              secondaryDelta="+11%"
              data={state.hourlySeries}
            />
          </div>
          <div className="lg:col-span-5">
            <ConversionBarsChart
              title={tx.funnelTitle}
              subtitle={tx.funnelSubtitle}
              headlineMetricLabel={tx.pickupRate}
              headlineValue={`${fulfillmentRate}%`}
              headlineDelta="+7%"
              stages={[
                { label: tx.stageCreated, count: eventOrders.length, percent: 100 },
                {
                  label: tx.stagePaid,
                  count: completedOrders.length,
                  percent: eventOrders.length
                    ? Math.round((completedOrders.length / eventOrders.length) * 100)
                    : 0,
                },
                {
                  label: tx.stagePrepped,
                  count: acceptedOrMoreCount,
                  percent: eventOrders.length
                    ? Math.round((acceptedOrMoreCount / eventOrders.length) * 100)
                    : 0,
                },
                {
                  label: tx.stageReadyOut,
                  count: preppedOrReadyCount,
                  percent: eventOrders.length
                    ? Math.round((preppedOrReadyCount / eventOrders.length) * 100)
                    : 0,
                },
              ]}
            />
          </div>
        </div>

        {/* Bottom Row: Arc Gauge + Payment Split + Sales by Bar */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-4 items-stretch">
          <div className="lg:col-span-3">
            <ArcGaugeCard
              title={tx.workforceTitle}
              value={String(activeTeamCount)}
              caption={tx.staffOnFloor}
              percentage={Math.round((activeTeamCount / Math.max(1, state.team.length)) * 100)}
              footerLabel={tx.totalOrgRoster}
              footerValue={String(state.team.length)}
            />
          </div>

          <div className="lg:col-span-5">
            <ChannelSplitBar
              title={tx.paymentChannelsTitle}
              summaryMetrics={[
                { label: tx.cashSales, value: formatFCFA(paymentMix.cash) },
                { label: 'Orange Money', value: formatFCFA(paymentMix.om) },
                { label: 'Wave', value: formatFCFA(paymentMix.wave) },
                { label: 'MTN Money', value: formatFCFA(paymentMix.mtn) },
                { label: tx.discounts, value: formatFCFA(paymentMix.discounts) },
              ]}
              channels={[
                {
                  label: 'Orange Money',
                  valueLabel: `${paymentMix.omPct}%`,
                  sharePercent: paymentMix.omPct,
                  colorClass: 'bg-amber-400',
                },
                {
                  label: tx.cashDrawer,
                  valueLabel: `${paymentMix.cashPct}%`,
                  sharePercent: paymentMix.cashPct,
                  colorClass: 'bg-emerald-500',
                },
                {
                  label: 'Wave',
                  valueLabel: `${paymentMix.wavePct}%`,
                  sharePercent: paymentMix.wavePct,
                  colorClass: 'bg-sky-500',
                },
                {
                  label: 'MTN Money',
                  valueLabel: `${paymentMix.mtnPct}%`,
                  sharePercent: paymentMix.mtnPct,
                  colorClass: 'bg-yellow-400',
                },
                {
                  label: tx.refundedVoid,
                  valueLabel: `${eventOrders.filter((o) => o.paymentStatus === 'Refunded').length}`,
                  sharePercent: 6,
                  colorClass: 'bg-slate-400',
                },
              ]}
            />
          </div>

          <div className="md:col-span-2 lg:col-span-4">
            <StationPerformanceTable title={tx.salesByBar} rows={barRows} />
          </div>
        </div>
      </div>
    );
  }

  if (activeTab === 'spaces') {
    return (
      <VenueLayoutView
        key={`owner-spc-${deepLink?.nonce ?? 0}`}
        mode="owner"
        initialSpaceId={deepLink?.entityType === 'space' ? deepLink?.entityId : undefined}
      />
    );
  }

  if (activeTab === 'tasks') {
    return (
      <ManagerTasksView
        key={`owner-tsk-${deepLink?.nonce ?? 0}`}
        initialTaskId={deepLink?.entityType === 'task' ? deepLink?.entityId : undefined}
      />
    );
  }

  if (activeTab === 'messages') {
    return (
      <TeamCommunicationView
        key={`owner-msg-${deepLink?.nonce ?? 0}`}
        initialConversationId={
          deepLink?.entityType === 'conversation' ? deepLink?.entityId : undefined
        }
        initialMode={deepLink?.entityType === 'announcement' ? 'announcements' : 'chats'}
      />
    );
  }

  if (activeTab === 'issues') {
    return (
      <IssuesReportsView
        key={`owner-iss-${deepLink?.nonce ?? 0}`}
        initialIssueId={deepLink?.entityType === 'issue' ? deepLink?.entityId : undefined}
      />
    );
  }

  if (activeTab === 'events_bars') {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 space-y-5">
          <section className="rounded-2xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Organization Events & Closure Control
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Only the Owner can confirm final event closure after Event Manager sign-off.
            </p>

            <div className="mt-4 space-y-3">
              {state.events.map((evt) => (
                <div
                  key={evt.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-200/80 p-4 dark:border-slate-800"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-white">
                        {evt.name}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {evt.venue} · {evt.dateLabel} · Target {formatFCFA(evt.targetRevenue)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={cn(
                        'rounded-md px-2 py-1 text-xs font-semibold',
                        evt.status === 'Active' &&
                          'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400',
                        evt.status === 'Closure Proposed' &&
                          'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400',
                        evt.status === 'Closed' &&
                          'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
                        evt.status === 'Draft' &&
                          'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-400'
                      )}
                    >
                      {evt.status}
                    </span>
                    {evt.status === 'Draft' && (
                      <button
                        type="button"
                        onClick={() => activateEvent(evt.id)}
                        className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                      >
                        Activate Event
                      </button>
                    )}
                    {evt.status === 'Active' && (
                      <button
                        type="button"
                        onClick={() => proposeEventClosure(evt.id)}
                        className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-amber-300 px-3 py-1.5 text-xs font-semibold text-amber-700 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-300"
                      >
                        Propose Closure
                      </button>
                    )}
                    {evt.status === 'Closure Proposed' && (
                      <button
                        type="button"
                        onClick={() => confirmEventClosure(evt.id)}
                        className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600"
                      >
                        <Lock className="h-3.5 w-3.5" />
                        Confirm Closure
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Configured Bars & Stations
            </h2>
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {state.bars.map((bar) => (
                <div
                  key={bar.id}
                  className="rounded-xl border border-slate-200/80 p-4 dark:border-slate-800"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-white">
                      {bar.name}
                    </span>
                    <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                      {bar.status}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {bar.zone} · Capacity {bar.capacityPerHour}/hr
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        <div className="lg:col-span-5 space-y-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newEvtName.trim()) return;
              createEvent(
                newEvtName.trim(),
                newEvtVenue.trim() || 'Main Venue',
                'Upcoming · Scheduled',
                Number(newEvtTarget) || 2500000
              );
              setNewEvtName('');
              setNewEvtVenue('');
            }}
            className="rounded-2xl border border-slate-200/80 bg-white p-6 space-y-3 dark:border-slate-800 dark:bg-slate-900"
          >
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Create New Event
            </h3>
            <input
              type="text"
              placeholder="Event name (e.g. Dakar Jazz Gala)"
              value={newEvtName}
              onChange={(e) => setNewEvtName(e.target.value)}
              required
              className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                type="text"
                placeholder="Venue"
                value={newEvtVenue}
                onChange={(e) => setNewEvtVenue(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
              <input
                type="number"
                placeholder="Target (FCFA)"
                value={newEvtTarget}
                onChange={(e) => setNewEvtTarget(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <button
              type="submit"
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600"
            >
              <Plus className="h-4 w-4" /> Create Event
            </button>
          </form>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newBarName.trim()) return;
              addBarStation(
                newBarName.trim(),
                newBarZone.trim() || 'Main Floor',
                Number(newBarCap) || 120
              );
              setNewBarName('');
              setNewBarZone('');
            }}
            className="rounded-2xl border border-slate-200/80 bg-white p-6 space-y-3 dark:border-slate-800 dark:bg-slate-900"
          >
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Add Bar Station
            </h3>
            <input
              type="text"
              placeholder="Bar name (e.g. Backstage Bar)"
              value={newBarName}
              onChange={(e) => setNewBarName(e.target.value)}
              required
              className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                type="text"
                placeholder="Zone"
                value={newBarZone}
                onChange={(e) => setNewBarZone(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
              <input
                type="number"
                placeholder="Drinks/hr"
                value={newBarCap}
                onChange={(e) => setNewBarCap(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <button
              type="submit"
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 text-xs font-semibold text-slate-900 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <Plus className="h-4 w-4" /> Add Bar Station
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (activeTab === 'team') {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 rounded-2xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Organization Roster & Employee Activity
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Assign roles, station assignments, and monitor live shift output.
              </p>
            </div>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-slate-400 dark:border-slate-800">
                  <th className="pb-2.5 font-medium">Member</th>
                  <th className="pb-2.5 font-medium">Role</th>
                  <th className="pb-2.5 font-medium">Bar</th>
                  <th className="pb-2.5 font-medium text-right">Orders</th>
                  <th className="pb-2.5 font-medium text-right">Avg Speed</th>
                  <th className="pb-2.5 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {state.team.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3 pr-3">
                      <div className="font-semibold text-slate-900 dark:text-white">{m.name}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{m.email}</div>
                    </td>
                    <td className="py-3 pr-3">
                      <select
                        aria-label={`Role for ${m.name}`}
                        value={m.role}
                        onChange={(e) => updateTeamMemberRole(m.id, e.target.value as Role)}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      >
                        <option value="owner">Owner</option>
                        <option value="manager">Event Manager</option>
                        <option value="cashier">Cashier</option>
                        <option value="bartender">Bartender</option>
                        <option value="staff">Staff</option>
                      </select>
                    </td>
                    <td className="py-3 pr-3 text-slate-600 dark:text-slate-300">
                      {state.bars.find((b) => b.id === m.assignedBarId)?.name || 'All Stations'}
                    </td>
                    <td className="py-3 px-2 text-right font-semibold tabular-nums text-slate-900 dark:text-white">
                      {m.ordersHandled}
                    </td>
                    <td className="py-3 px-2 text-right tabular-nums text-slate-600 dark:text-slate-300">
                      {m.avgSpeedSeconds ? `${m.avgSpeedSeconds}s` : '—'}
                    </td>
                    <td className="py-3 pl-2 text-right">
                      {m.role !== 'owner' && (
                        <button
                          type="button"
                          onClick={() => removeTeamMember(m.id)}
                          aria-label={`Remove ${m.name}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!newMemberEmail.trim()) return;
            createInvitation({
              email: newMemberEmail.trim(),
              role: newMemberRole,
              eventId: inviteEventId || undefined,
            });
            setNewMemberEmail('');
          }}
          className="lg:col-span-4 rounded-2xl border border-slate-200/80 bg-white p-6 space-y-3 h-fit dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <UserPlus className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <span>Invite Team Member</span>
          </div>
          <input
            type="email"
            placeholder="Email address"
            value={newMemberEmail}
            onChange={(e) => setNewMemberEmail(e.target.value)}
            required
            className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />
          <select
            value={newMemberRole}
            onChange={(e) => setNewMemberRole(e.target.value as Role)}
            className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          >
            <option value="manager">Event Manager</option>
            <option value="cashier">Cashier</option>
            <option value="bartender">Bartender</option>
            <option value="staff">Staff</option>
          </select>
          <select
            aria-label="Invitation scope"
            value={inviteEventId}
            onChange={(e) => setInviteEventId(e.target.value)}
            className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          >
            <option value="">{locale === 'fr' ? 'Organisation entière' : 'Organization-wide'}</option>
            {state.events.map((evt) => (
              <option key={evt.id} value={evt.id}>
                {evt.name}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="min-h-[44px] w-full rounded-xl bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600"
          >
            {locale === 'fr' ? 'Envoyer l\'invitation' : 'Send invitation'}
          </button>
          <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              {locale === 'fr' ? 'Invitations en attente' : 'Pending invitations'}
            </p>
            {state.invitations.filter((inv) => inv.status === 'Pending').length === 0 ? (
              <p className="text-xs text-slate-400">{locale === 'fr' ? 'Aucune invitation en attente.' : 'No pending invitations.'}</p>
            ) : (
              state.invitations
                .filter((inv) => inv.status === 'Pending')
                .map((inv) => (
                  <div key={inv.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 px-3 py-2 dark:border-slate-800">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">{inv.email}</p>
                      <p className="text-[11px] text-slate-400">
                        {inv.role}
                        {inv.eventId ? ` · ${state.events.find((e) => e.id === inv.eventId)?.name ?? ''}` : ''}
                        {` · ${locale === 'fr' ? 'expire' : 'expires'} ${formatDateTime(inv.expiresAt)}`}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => revokeInvitation(inv.id)}
                      className="inline-flex min-h-[44px] shrink-0 items-center rounded-lg px-2 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                    >
                      {locale === 'fr' ? 'Révoquer' : 'Revoke'}
                    </button>
                  </div>
                ))
            )}
          </div>
        </form>
      </div>
    );
  }

  if (activeTab === 'catalog') {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 rounded-2xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Catalog & Pricing Matrix
          </h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-slate-400 dark:border-slate-800">
                  <th className="pb-2.5 font-medium">Product</th>
                  <th className="pb-2.5 font-medium">Category</th>
                  <th className="pb-2.5 font-medium">Bar</th>
                  <th className="pb-2.5 font-medium text-right">Stock</th>
                  <th className="pb-2.5 font-medium text-right">Unit Price</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {state.products.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2.5 font-semibold text-slate-900 dark:text-white">{p.name}</td>
                    <td className="py-2.5 text-slate-500 dark:text-slate-400">{p.category}</td>
                    <td className="py-2.5 text-slate-600 dark:text-slate-300">
                      {state.bars.find((b) => b.id === p.barId)?.name}
                    </td>
                    <td className="py-2.5 text-right tabular-nums">
                      <span
                        className={cn(
                          'font-semibold',
                          p.isOutOfStock || p.stock === 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : p.stock <= p.lowStockThreshold
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                        )}
                      >
                        {p.stock}
                      </span>
                    </td>
                    <td className="py-2.5 text-right font-semibold tabular-nums text-slate-900 dark:text-white">
                      {formatFCFA(p.price)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!prodName.trim()) return;
            upsertProduct({
              name: prodName.trim(),
              category: prodCat,
              price: Number(prodPrice) || 3000,
              barId: prodBar,
              stock: Number(prodStock) || 30,
              lowStockThreshold: 10,
              isOutOfStock: false,
              prepSecondsEstimate: 45,
            });
            setProdName('');
          }}
          className="lg:col-span-4 rounded-2xl border border-slate-200/80 bg-white p-6 space-y-3 h-fit dark:border-slate-800 dark:bg-slate-900"
        >
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Add Catalog Item</h3>
          <input
            type="text"
            placeholder="Drink or item name"
            value={prodName}
            onChange={(e) => setProdName(e.target.value)}
            required
            className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />
          <select
            value={prodCat}
            onChange={(e) => setProdCat(e.target.value as ProductCategory)}
            className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          >
            <option value="Cocktails">Cocktails</option>
            <option value="Beers & Cider">Beers & Cider</option>
            <option value="Soft & Water">Soft & Water</option>
            <option value="Spirits & Bottles">Spirits & Bottles</option>
            <option value="Snacks">Snacks</option>
          </select>
          <div className="grid grid-cols-2 gap-3">
            <input
              type="number"
              placeholder="Price FCFA"
              value={prodPrice}
              onChange={(e) => setProdPrice(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <input
              type="number"
              placeholder="Initial Stock"
              value={prodStock}
              onChange={(e) => setProdStock(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
          <select
            value={prodBar}
            onChange={(e) => setProdBar(e.target.value)}
            className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          >
            {state.bars.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="min-h-[44px] w-full rounded-xl bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600"
          >
            Save Product
          </button>
        </form>
      </div>
    );
  }

  if (activeTab === 'sales') {
    const filtered = state.orders.filter((o) => {
      if (o.eventId !== state.activeEventId) return false;
      const matchQuery =
        !searchQuery.trim() ||
        o.reference.toLowerCase().includes(searchQuery.toLowerCase()) ||
        o.ticketCode.toLowerCase().includes(searchQuery.toLowerCase()) ||
        o.cashierName.toLowerCase().includes(searchQuery.toLowerCase());
      const matchStatus = statusFilter === 'All' || o.paymentStatus === statusFilter;
      return matchQuery && matchStatus;
    });

    return (
      <div className="rounded-2xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Global Sales & Transaction Ledger
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Audit all cashier sales and approve pending refund authorizations.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search TX / Ticket..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <option value="All">All Statuses</option>
              <option value="Completed">Completed</option>
              <option value="Pending">Pending</option>
              <option value="Failed">Failed</option>
              <option value="Refunded">Refunded</option>
            </select>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 text-slate-400 dark:border-slate-800">
                <th className="pb-2.5 font-medium">Reference</th>
                <th className="pb-2.5 font-medium">Cashier & Bar</th>
                <th className="pb-2.5 font-medium">Method</th>
                <th className="pb-2.5 font-medium">Status</th>
                <th className="pb-2.5 font-medium text-right">Amount</th>
                <th className="pb-2.5 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((o) => (
                <tr key={o.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-3 pr-3 font-mono font-semibold text-slate-900 dark:text-white">
                    {o.reference} · {o.ticketCode}
                  </td>
                  <td className="py-3 pr-3 text-slate-600 dark:text-slate-300">
                    {o.cashierName} · {o.barName}
                  </td>
                  <td className="py-3 pr-3 text-slate-700 dark:text-slate-300">{o.paymentMethod}</td>
                  <td className="py-3 pr-3">
                    <span
                      className={cn(
                        'font-semibold',
                        o.paymentStatus === 'Completed' && 'text-emerald-600 dark:text-emerald-400',
                        o.paymentStatus === 'Failed' && 'text-rose-600 dark:text-rose-400',
                        o.paymentStatus === 'Pending' && 'text-amber-600 dark:text-amber-400',
                        o.paymentStatus === 'Refunded' && 'text-slate-500'
                      )}
                    >
                      {o.paymentStatus}
                    </span>
                  </td>
                  <td className="py-3 px-2 text-right font-semibold tabular-nums text-slate-900 dark:text-white">
                    {formatFCFA(o.total)}
                  </td>
                  <td className="py-3 pl-2 text-right">
                    {o.refundRequested && o.paymentStatus !== 'Refunded' ? (
                      <button
                        type="button"
                        onClick={() => authorizeOrderRefund(o.id, 'Moussa Kane (Owner)')}
                        className="rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-500"
                      >
                        Approve Refund
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-400">{formatDateTime(o.createdAt)}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // reports tab: Owner stock adjustment approvals + Cash Variance audit + CSV export
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Stock Governance & Historical Event Reports
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Approve high-value stock adjustments, inspect register variances, and export CSV logs.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportCSV}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600"
        >
          <Download className="h-4 w-4" />
          Export CSV Report
        </button>
      </div>

      <section className="rounded-2xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Audit Trail</h3>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          Server-written record of financial, stock, cash and administrative actions for the active organization.
        </p>
        <div className="mt-4 overflow-x-auto">
          {state.auditLogs.length === 0 ? (
            <p className="text-xs text-slate-400">No audit entries yet for this organization.</p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-slate-400 dark:border-slate-800">
                  <th className="pb-2 pr-3 font-medium">When</th>
                  <th className="pb-2 pr-3 font-medium">Actor</th>
                  <th className="pb-2 pr-3 font-medium">Action</th>
                  <th className="pb-2 font-medium">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {state.auditLogs.slice(0, 50).map((a) => (
                  <tr key={a.id}>
                    <td className="py-2 pr-3 whitespace-nowrap tabular-nums text-slate-500 dark:text-slate-400">{formatDateTime(a.createdAt)}</td>
                    <td className="py-2 pr-3 whitespace-nowrap">{a.actorName} <span className="text-slate-400">({a.actorRole})</span></td>
                    <td className="py-2 pr-3 whitespace-nowrap font-mono">{a.action}</td>
                    <td className="py-2">{a.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="rounded-2xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <ShieldAlert className="h-4 w-4 text-amber-500" />
            <span>Stock Adjustments Requiring Authorization</span>
          </div>
          <div className="mt-4 space-y-3">
            {state.stockAdjustments.map((adj) => (
              <div
                key={adj.id}
                className="rounded-xl border border-slate-200/80 p-4 dark:border-slate-800"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">
                      {adj.productName} · {adj.barName}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {adj.currentQty} → {adj.proposedQty} units · By {adj.requestedBy}
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{adj.reason}</p>
                  </div>
                  <span
                    className={cn(
                      'text-xs font-semibold',
                      adj.status === 'Pending' && 'text-amber-600 dark:text-amber-400',
                      adj.status === 'Approved' && 'text-emerald-600 dark:text-emerald-400',
                      adj.status === 'Rejected' && 'text-rose-600 dark:text-rose-400'
                    )}
                  >
                    {adj.status}
                  </span>
                </div>
                {adj.status === 'Pending' && (
                  <div className="mt-3 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => reviewStockAdjustment(adj.id, 'Approved')}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => reviewStockAdjustment(adj.id, 'Rejected')}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                    >
                      <XCircle className="h-3.5 w-3.5" /> Reject
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Cash Register Reconciliation & Variance Audit
          </h3>
          <div className="mt-4 space-y-3">
            {state.cashSessions.map((ses) => (
              <div
                key={ses.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 p-3.5 text-xs dark:border-slate-800"
              >
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">
                    {ses.cashierName} · {ses.status === 'open' ? 'Active Shift' : 'Closed Shift'}
                  </div>
                  <div className="mt-0.5 text-slate-500 dark:text-slate-400 tabular-nums">
                    Theoretical {formatFCFA(ses.theoreticalBalance)}
                    {ses.countedCash !== undefined && ` · Counted ${formatFCFA(ses.countedCash)}`}
                  </div>
                </div>
                <div className="text-right tabular-nums">
                  {ses.variance === undefined ? (
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">Open</span>
                  ) : (
                    <span
                      className={cn(
                        'font-bold',
                        ses.variance === 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      )}
                    >
                      {ses.variance > 0 ? '+' : ''}
                      {formatFCFA(ses.variance)}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
