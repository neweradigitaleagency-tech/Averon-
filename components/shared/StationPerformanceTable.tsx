'use client';

import React from 'react';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { formatFCFA } from '@/lib/format';

export interface StationRow {
  id: string;
  name: string;
  ordersCount: number;
  trend: 'up' | 'down';
  revenue?: number;
  avgPrepLabel?: string;
}

interface StationPerformanceTableProps {
  title: string;
  rows: StationRow[];
  hideFinancials?: boolean;
}

export function StationPerformanceTable({
  title,
  rows,
  hideFinancials = false,
}: StationPerformanceTableProps) {
  return (
    <section
      aria-label={title}
      className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900"
    >
      <h2 className="text-sm font-semibold text-slate-900 dark:text-white">{title}</h2>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-100 text-slate-400 dark:border-slate-800 dark:text-slate-500">
              <th className="pb-2.5 font-medium">Station</th>
              <th className="pb-2.5 font-medium text-right">Orders</th>
              <th className="pb-2.5 font-medium text-right">
                {hideFinancials ? 'Avg Prep' : 'Net Revenue'}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {rows.map((row) => (
              <tr key={row.id} className="group transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                <td className="py-2.5 pr-2 font-medium text-slate-800 dark:text-slate-200 truncate max-w-[140px]">
                  {row.name}
                </td>
                <td className="py-2.5 px-2 text-right tabular-nums text-slate-700 dark:text-slate-300">
                  <span className="inline-flex items-center justify-end gap-1">
                    <span>{row.ordersCount}</span>
                    {row.trend === 'up' ? (
                      <ArrowUpRight className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                    ) : (
                      <ArrowDownRight className="h-3.5 w-3.5 text-rose-500" aria-hidden="true" />
                    )}
                  </span>
                </td>
                <td className="py-2.5 pl-2 text-right font-semibold tabular-nums text-slate-900 dark:text-white">
                  {hideFinancials
                    ? row.avgPrepLabel || '52s'
                    : formatFCFA(row.revenue || 0)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
