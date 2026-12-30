'use client';

import React, { useState } from 'react';
import { cn } from '@/lib/utils';

export interface FunnelStage {
  label: string;
  count: number;
  percent: number;
}

interface ConversionBarsChartProps {
  title: string;
  subtitle: string;
  headlineMetricLabel: string;
  headlineValue: string;
  headlineDelta: string;
  stages: FunnelStage[];
}

export function ConversionBarsChart({
  title,
  subtitle,
  headlineMetricLabel,
  headlineValue,
  headlineDelta,
  stages,
}: ConversionBarsChartProps) {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const barsPerStage = 5;

  return (
    <section
      aria-label={title}
      className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">{title}</h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
        </div>

        <div className="text-right shrink-0">
          <div className="text-xs text-slate-500 dark:text-slate-400">{headlineMetricLabel}</div>
          <div className="mt-0.5 flex items-center justify-end gap-2">
            <span className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
              {headlineValue}
            </span>
            <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400 tabular-nums">
              {headlineDelta}
            </span>
          </div>
        </div>
      </div>

      {/* Segmented vertical bars inspired directly by the reference Sales conversion card */}
      <div className="mt-6 grid grid-cols-4 gap-3 sm:gap-4 items-end pt-4">
        {stages.map((stage, sIdx) => {
          const barHeightPct = Math.max(22, Math.min(100, stage.percent));
          const isSelected = selectedIdx === sIdx;
          return (
            <button
              key={stage.label}
              type="button"
              onClick={() => setSelectedIdx(isSelected ? null : sIdx)}
              className={cn(
                'group flex flex-col items-start text-left focus-visible:outline-none rounded-xl p-1 -m-1 transition-colors',
                isSelected && 'bg-slate-50 dark:bg-slate-800/60'
              )}
            >
              <span className="mb-2 text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {stage.percent}%
              </span>

              <div className="flex h-32 w-full items-end gap-1">
                {Array.from({ length: barsPerStage }).map((_, bIdx) => {
                  const isLeadBar = bIdx === 0;
                  return (
                    <span
                      key={bIdx}
                      style={{ height: `${barHeightPct}%` }}
                      className={cn(
                        'flex-1 rounded-full transition-transform duration-200 group-hover:scale-y-[1.03] origin-bottom',
                        isLeadBar
                          ? 'bg-emerald-500 dark:bg-emerald-400'
                          : 'bg-slate-200/80 dark:bg-slate-800'
                      )}
                    />
                  );
                })}
              </div>

              <div className="mt-3 w-full">
                <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                  {stage.label}
                </div>
                <div className="mt-0.5 text-xs font-semibold text-slate-900 dark:text-white tabular-nums">
                  {stage.count}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
