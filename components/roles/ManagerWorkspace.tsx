'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Megaphone,
  MessageSquare,
  ShieldCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { useAveron } from '@/lib/averon-store';
import { formatDateTime, formatFCFA, formatNumber } from '@/lib/format';
import { MetricCard } from '@/components/charts/MetricCard';
import { SalesSplineChart } from '@/components/charts/SalesSplineChart';
import { StationPerformanceTable } from '@/components/shared/StationPerformanceTable';
import { ManagerStaffView } from '@/components/roles/ManagerStaffView';
import { ManagerTasksView } from '@/components/roles/ManagerTasksView';
import { TeamCommunicationView } from '@/components/shared/TeamCommunicationView';
import { IssuesReportsView } from '@/components/shared/IssuesReportsView';
import { VenueLayoutView } from '@/components/shared/VenueLayoutView';
import { DeepLinkTarget } from '@/types/averon';
import { cn } from '@/lib/utils';
import { COPY } from '@/lib/i18n';

export function ManagerWorkspace({
  activeTab,
  onNavigate,
  deepLink,
}: {
  activeTab: string;
  onNavigate?: (tab: string) => void;
  deepLink?: DeepLinkTarget | null;
}) {
  const {
    state,
    reviewStockAdjustment,
    authorizeOrderRefund,
    createIncident,
    resolveIncident,
    proposeEventClosure,
    triggerDeepLink,
    locale,
  } = useAveron();
  const tc = COPY[locale];
  const tx = tc.workspaces.manager;

  const [incTitle, setIncTitle] = useState('');
  const [incSeverity, setIncSeverity] = useState<'Low' | 'Medium' | 'High'>('Medium');
  const [incBar, setIncBar] = useState(state.bars[0]?.id || '');
  const [incNotes, setIncNotes] = useState('');

  const activeEvent = state.events.find((e) => e.id === state.activeEventId) || state.events[0];
  const eventOrders = useMemo(
    () => state.orders.filter((o) => o.eventId === state.activeEventId),
    [state.orders, state.activeEventId]
  );
  const completedOrders = eventOrders.filter((o) => o.paymentStatus === 'Completed');
  const totalSales = completedOrders.reduce((s, o) => s + o.total, 0);
  const activeQueueCount = completedOrders.filter(
    (o) =>
      o.fulfillmentStatus === 'Pending' ||
      o.fulfillmentStatus === 'Accepted' ||
      o.fulfillmentStatus === 'Preparing'
  ).length;
  const openIncidents = state.incidents.filter((i) => i.status === 'Open').length;
  const pendingAdjustments = state.stockAdjustments.filter((a) => a.status === 'Pending').length;
  const refundRequests = state.orders.filter((o) => o.refundRequested && o.paymentStatus !== 'Refunded');
  const closedVariances = state.cashSessions.filter(
    (s) => s.status === 'closed' && s.variance !== undefined && s.variance !== 0
  );

  if (activeTab === 'dashboard') {
    const barRows = state.bars.map((bar) => {
      const bOrders = completedOrders.filter((o) => o.barId === bar.id);
      return {
        id: bar.id,
        name: bar.name,
        ordersCount: bOrders.length,
        trend: (bOrders.length >= 2 ? 'up' : 'down') as 'up' | 'down',
        revenue: bOrders.reduce((s, o) => s + o.total, 0),
      };
    });

    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <MetricCard
            index={0}
            title={tx.eventShiftRevenue}
            value={formatFCFA(totalSales)}
            deltaText="+19%"
            trend="up"
            subtitle={tx.clearedOrders(completedOrders.length)}
          />
          <MetricCard
            index={1}
            title={tx.activeBarQueue}
            value={formatNumber(activeQueueCount)}
            deltaText={tx.live}
            trend="neutral"
            subtitle={tx.ordersInPrep}
          />
          <MetricCard
            index={2}
            title={tx.stockApprovalsMetric}
            value={formatNumber(pendingAdjustments)}
            deltaText={pendingAdjustments > 0 ? tx.actionNeeded : tx.clear}
            trend={pendingAdjustments > 0 ? 'down' : 'up'}
            subtitle={tx.bartenderProposals}
          />
          <MetricCard
            index={3}
            title={tx.openIncidents}
            value={formatNumber(openIncidents)}
            deltaText={openIncidents > 0 ? tx.active : tx.nominal}
            trend={openIncidents > 0 ? 'down' : 'up'}
            subtitle={tx.floorTerminalIssues}
          />
          <MetricCard
            index={4}
            title={tx.cashVarianceAlerts}
            value={formatNumber(closedVariances.length)}
            deltaText={closedVariances.length ? tx.check : '0 F'}
            trend={closedVariances.length ? 'down' : 'up'}
            subtitle={tx.flaggedFromCloses}
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          <div className="lg:col-span-7">
            <SalesSplineChart
              title={tx.throughputTitle}
              subtitle={tx.throughputSubtitle}
              primaryLabel={tx.clearedSales}
              primaryValue={formatFCFA(totalSales)}
              primaryDelta="+15%"
              secondaryLabel={tx.orders}
              secondaryValue={formatNumber(eventOrders.length)}
              secondaryDelta="+9%"
              data={state.hourlySeries}
            />
          </div>
          <div className="lg:col-span-5">
            <StationPerformanceTable title={tx.barStationOutput} rows={barRows} />
          </div>
        </div>

        {/* Operational Coordination Summary */}
        {(() => {
          const staffList = state.team.filter((m) => m.role === 'staff');
          const staffOnDuty = staffList.filter((m) => m.dutyStatus === 'On Duty').length;
          const evtTasks = state.staffTasks.filter((t) => t.eventId === state.activeEventId);
          const pendingTasks = evtTasks.filter((t) => t.status === 'Pending').length;
          const inProgressTasks = evtTasks.filter((t) => t.status === 'In Progress').length;
          const completedTasks = evtTasks.filter((t) => t.status === 'Completed').length;
          const urgentTasks = evtTasks.filter(
            (t) => t.priority === 'Urgent' && t.status !== 'Completed' && t.status !== 'Cancelled'
          ).length;
          const unresolvedIssues = state.operationalIssues.filter(
            (i) => i.eventId === state.activeEventId && (i.status === 'Open' || i.status === 'In Progress')
          ).length;
          const recentAnns = state.announcements
            .filter((a) => a.eventId === state.activeEventId)
            .slice(0, 3);

          return (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <section className="lg:col-span-7 rounded-2xl border border-slate-200/80 bg-white p-6 space-y-4 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {tx.coordinationTitle}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {activeEvent?.name} · {activeEvent?.status}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => onNavigate?.('tasks')}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600"
                    >
                      <ClipboardList className="h-3.5 w-3.5" /> {tc.nav.items.tasks}
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate?.('staff_mgmt')}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                    >
                      <Users className="h-3.5 w-3.5" /> {tc.nav.items.staffMgmt}
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate?.('messages')}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                    >
                      <MessageSquare className="h-3.5 w-3.5" /> {tc.nav.items.messages}
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate?.('issues')}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                    >
                      <AlertTriangle className="h-3.5 w-3.5" /> {tc.nav.items.issues}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-center">
                  <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
                    <div className="text-[11px] text-slate-500">{tx.totalStaff}</div>
                    <div className="mt-1 text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                      {staffList.length}
                    </div>
                  </div>
                  <div className="rounded-xl bg-emerald-50/70 p-3 dark:bg-emerald-950/30">
                    <div className="text-[11px] text-emerald-700 dark:text-emerald-300">{tx.onDuty}</div>
                    <div className="mt-1 text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                      {staffOnDuty}
                    </div>
                  </div>
                  <div className="rounded-xl bg-amber-50/70 p-3 dark:bg-amber-950/30">
                    <div className="text-[11px] text-amber-700 dark:text-amber-300">{tx.pending}</div>
                    <div className="mt-1 text-lg font-bold tabular-nums text-amber-700 dark:text-amber-300">
                      {pendingTasks}
                    </div>
                  </div>
                  <div className="rounded-xl bg-sky-50/70 p-3 dark:bg-sky-950/30">
                    <div className="text-[11px] text-sky-700 dark:text-sky-300">{tx.inProgress}</div>
                    <div className="mt-1 text-lg font-bold tabular-nums text-sky-700 dark:text-sky-300">
                      {inProgressTasks}
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
                    <div className="text-[11px] text-slate-500">{tx.completed}</div>
                    <div className="mt-1 text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                      {completedTasks}
                    </div>
                  </div>
                  <div className="rounded-xl bg-rose-50/70 p-3 dark:bg-rose-950/30">
                    <div className="text-[11px] text-rose-700 dark:text-rose-300">{tx.urgentIssues}</div>
                    <div className="mt-1 text-lg font-bold tabular-nums text-rose-700 dark:text-rose-300">
                      {urgentTasks + unresolvedIssues}
                    </div>
                  </div>
                </div>
              </section>

              <section className="lg:col-span-5 rounded-2xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                    <Megaphone className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    {tx.recentAnnouncements}
                  </h2>
                  <button
                    type="button"
                    onClick={() => onNavigate?.('messages')}
                    className="inline-flex min-h-[44px] items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400"
                  >
                    {tx.broadcast} <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="space-y-2.5">
                  {recentAnns.length === 0 ? (
                    <p className="text-xs text-slate-400">{tx.noAnnouncements}</p>
                  ) : (
                    recentAnns.map((ann) => (
                      <div key={ann.id} className="rounded-xl border border-slate-100 p-3 text-xs dark:border-slate-800">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900 dark:text-white truncate">
                            {ann.title}
                          </span>
                          <span className="text-[11px] text-slate-400 shrink-0">{ann.type}</span>
                        </div>
                        <p className="mt-1 text-slate-500 dark:text-slate-400 line-clamp-1">{ann.body}</p>
                      </div>
                    ))
                  )}
                </div>
              </section>
            </div>
          );
        })()}

        {/* Live Cashier & Bartender Productivity Feed */}
        <section className="rounded-2xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            {tx.liveActivityTitle}
          </h2>
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {state.team
              .filter((m) => m.role === 'cashier' || m.role === 'bartender')
              .map((m) => (
                <div
                  key={m.id}
                  className="rounded-xl border border-slate-200/80 p-4 dark:border-slate-800"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {m.name}
                    </span>
                    <span className="text-[11px] font-semibold capitalize text-emerald-600 dark:text-emerald-400">
                      {tc.roles[m.role]}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    <span>{tx.handledCount(m.ordersHandled)}</span>
                    <span>{tx.avgSpeed(m.avgSpeedSeconds)}</span>
                  </div>
                </div>
              ))}
          </div>
        </section>
      </div>
    );
  }

  if (activeTab === 'staff_mgmt') {
    return (
      <ManagerStaffView
        onAssignTask={(staffId) => {
          triggerDeepLink({ tab: 'tasks', entityType: 'task', entityId: `assign:${staffId}` });
          onNavigate?.('tasks');
        }}
        onMessageMember={(conversationId) => {
          triggerDeepLink({ tab: 'messages', entityType: 'conversation', entityId: conversationId });
          onNavigate?.('messages');
        }}
      />
    );
  }

  if (activeTab === 'tasks') {
    const isPreselect = deepLink?.entityId?.startsWith('assign:');
    const preselectedAssigneeId = isPreselect ? deepLink?.entityId?.replace('assign:', '') : null;
    const initialTaskId = !isPreselect && deepLink?.entityType === 'task' ? deepLink?.entityId : null;
    return (
      <ManagerTasksView
        key={`mgr-tasks-${deepLink?.nonce ?? 0}`}
        initialTaskId={initialTaskId}
        preselectedAssigneeId={preselectedAssigneeId}
      />
    );
  }

  if (activeTab === 'messages') {
    return (
      <TeamCommunicationView
        key={`mgr-msg-${deepLink?.nonce ?? 0}`}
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
        key={`mgr-iss-${deepLink?.nonce ?? 0}`}
        initialIssueId={deepLink?.entityType === 'issue' ? deepLink?.entityId : undefined}
      />
    );
  }

  if (activeTab === 'spaces') {
    return (
      <VenueLayoutView
        key={`mgr-spc-${deepLink?.nonce ?? 0}`}
        mode="manager"
        initialSpaceId={deepLink?.entityType === 'space' ? deepLink?.entityId : undefined}
      />
    );
  }

  if (activeTab === 'bars_teams') {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {state.bars.map((bar) => {
          const staff = state.team.filter((m) => m.assignedBarId === bar.id);
          const barProducts = state.products.filter((p) => p.barId === bar.id);
          const lowItems = barProducts.filter((p) => p.stock <= p.lowStockThreshold || p.isOutOfStock);
          return (
            <section
              key={bar.id}
              className="rounded-2xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    {bar.name}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {bar.zone} · Target {bar.capacityPerHour} orders/hr
                  </p>
                </div>
                <span className="rounded-md bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
                  {bar.status}
                </span>
              </div>

              <div className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-800">
                <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Assigned Cashiers & Bartenders
                </div>
                <div className="mt-2 space-y-2">
                  {staff.map((m) => (
                    <div key={m.id} className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {m.name} ({m.role})
                      </span>
                      <span className="tabular-nums text-slate-500 dark:text-slate-400">
                        {m.ordersHandled} orders · {m.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {lowItems.length > 0 && (
                <div className="mt-4 rounded-xl bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                  Stock Watch: {lowItems.map((i) => `${i.name} (${i.stock})`).join(', ')}
                </div>
              )}
            </section>
          );
        })}
      </div>
    );
  }

  if (activeTab === 'orders_refunds') {
    return (
      <div className="space-y-5">
        {refundRequests.length > 0 && (
          <section className="rounded-2xl border border-amber-300 bg-amber-50 p-5 dark:border-amber-800 dark:bg-amber-950/30">
            <h2 className="text-sm font-semibold text-amber-950 dark:text-amber-200">
              Pending Cashier Refund Authorizations ({refundRequests.length})
            </h2>
            <div className="mt-3 space-y-2">
              {refundRequests.map((o) => (
                <div
                  key={o.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white p-3.5 text-xs dark:bg-slate-900"
                >
                  <div>
                    <span className="font-mono font-semibold text-slate-900 dark:text-white">
                      {o.reference} ({o.ticketCode})
                    </span>
                    <span className="mx-2 text-slate-400">·</span>
                    <span>
                      {o.cashierName} · {formatFCFA(o.total)} ({o.paymentMethod})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => authorizeOrderRefund(o.id, 'Fatou Ndiaye (Manager)')}
                    className="min-h-[44px] rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600"
                  >
                    Authorize Refund
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="rounded-2xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Live Order Supervision
          </h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-slate-400 dark:border-slate-800">
                  <th className="pb-2.5 font-medium">Ticket</th>
                  <th className="pb-2.5 font-medium">Bar</th>
                  <th className="pb-2.5 font-medium">Payment</th>
                  <th className="pb-2.5 font-medium">Prep Status</th>
                  <th className="pb-2.5 font-medium text-right">Total</th>
                  <th className="pb-2.5 font-medium text-right">Manager Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {eventOrders.map((o) => (
                  <tr key={o.id}>
                    <td className="py-3 font-mono font-semibold text-slate-900 dark:text-white">
                      {o.ticketCode} · {o.reference}
                    </td>
                    <td className="py-3 text-slate-600 dark:text-slate-300">{o.barName}</td>
                    <td className="py-3 text-slate-700 dark:text-slate-300">
                      {o.paymentMethod} ({o.paymentStatus})
                    </td>
                    <td className="py-3 font-semibold text-emerald-600 dark:text-emerald-400">
                      {o.fulfillmentStatus}
                    </td>
                    <td className="py-3 text-right font-semibold tabular-nums">
                      {formatFCFA(o.total)}
                    </td>
                    <td className="py-3 text-right">
                      {o.paymentStatus === 'Completed' && (
                        <button
                          type="button"
                          onClick={() => authorizeOrderRefund(o.id, 'Fatou Ndiaye (Manager)')}
                          className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                        >
                          Authorize Refund
                        </button>
                      )}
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

  if (activeTab === 'stock') {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="rounded-2xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Stock Adjustment Proposals
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Validate routine bar adjustments. Items flagged as high-value require Owner approval.
          </p>

          <div className="mt-4 space-y-3">
            {state.stockAdjustments.map((adj) => (
              <div
                key={adj.id}
                className="rounded-xl border border-slate-200/80 p-4 dark:border-slate-800"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">
                      {adj.productName} ({adj.barName})
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {adj.currentQty} → {adj.proposedQty} units · {adj.requestedBy}
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{adj.reason}</p>
                  </div>
                  <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    {adj.status}
                  </span>
                </div>

                {adj.status === 'Pending' && (
                  <div className="mt-3 flex items-center gap-2">
                    {adj.requiresOwner ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
                        <ShieldCheck className="h-4 w-4" /> Escalated — Requires Owner Authorization
                      </span>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => reviewStockAdjustment(adj.id, 'Approved')}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Validate
                        </button>
                        <button
                          type="button"
                          onClick={() => reviewStockAdjustment(adj.id, 'Rejected')}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
                        >
                          <XCircle className="h-3.5 w-3.5" /> Reject
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Live Inventory Across All Bars
          </h2>
          <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
            {state.products.map((p) => (
              <div key={p.id} className="flex items-center justify-between py-2.5 text-xs">
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">{p.name}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {state.bars.find((b) => b.id === p.barId)?.name}
                  </div>
                </div>
                <span
                  className={cn(
                    'font-semibold tabular-nums',
                    p.isOutOfStock || p.stock === 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : p.stock <= p.lowStockThreshold
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                  )}
                >
                  {p.isOutOfStock ? 'Rupture (0)' : `${p.stock} units`}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    );
  }

  // incidents & event closure proposal
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-7 space-y-5">
        <section className="rounded-2xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Event Closure Proposal
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Managers propose closure; final sign-off is locked to the Owner role.
              </p>
            </div>
            {activeEvent?.status === 'Active' ? (
              <button
                type="button"
                onClick={() => proposeEventClosure(activeEvent.id)}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600"
              >
                <ClipboardCheck className="h-4 w-4" />
                Propose Event Closure
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-xl bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                <Clock className="h-3.5 w-3.5" /> {activeEvent?.status} (Awaiting Owner)
              </span>
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Operational Incident Log
          </h2>
          <div className="mt-4 space-y-3">
            {state.incidents.map((inc) => (
              <div
                key={inc.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-200/80 p-4 dark:border-slate-800"
              >
                <div>
                  <div className="flex items-center gap-2 text-xs">
                    <span
                      className={cn(
                        'font-semibold',
                        inc.severity === 'High' && 'text-rose-600 dark:text-rose-400',
                        inc.severity === 'Medium' && 'text-amber-600 dark:text-amber-400',
                        inc.severity === 'Low' && 'text-slate-600 dark:text-slate-300'
                      )}
                    >
                      {inc.severity} Severity
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-slate-500">{formatDateTime(inc.createdAt)}</span>
                  </div>
                  <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                    {inc.title}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">{inc.notes}</p>
                </div>
                {inc.status === 'Open' ? (
                  <button
                    type="button"
                    onClick={() => resolveIncident(inc.id)}
                    className="min-h-[44px] shrink-0 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                  >
                    Mark Resolved
                  </button>
                ) : (
                  <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                    Resolved
                  </span>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!incTitle.trim()) return;
          createIncident(incTitle.trim(), incSeverity, incBar, incNotes.trim());
          setIncTitle('');
          setIncNotes('');
        }}
        className="lg:col-span-5 rounded-2xl border border-slate-200/80 bg-white p-6 space-y-3 h-fit dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
          <AlertTriangle className="h-4 w-4 text-amber-500" />
          <span>Report Operational Incident</span>
        </div>
        <input
          type="text"
          placeholder="Incident summary"
          value={incTitle}
          onChange={(e) => setIncTitle(e.target.value)}
          required
          className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
        />
        <div className="grid grid-cols-2 gap-3">
          <select
            value={incSeverity}
            onChange={(e) => setIncSeverity(e.target.value as 'Low' | 'Medium' | 'High')}
            className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          >
            <option value="Low">Low</option>
            <option value="Medium">Medium</option>
            <option value="High">High</option>
          </select>
          <select
            value={incBar}
            onChange={(e) => setIncBar(e.target.value)}
            className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          >
            {state.bars.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </div>
        <textarea
          rows={3}
          placeholder="Action taken or details..."
          value={incNotes}
          onChange={(e) => setIncNotes(e.target.value)}
          className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
        />
        <button
          type="submit"
          className="min-h-[44px] w-full rounded-xl bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600"
        >
          Log Incident
        </button>
      </form>
    </div>
  );
}
