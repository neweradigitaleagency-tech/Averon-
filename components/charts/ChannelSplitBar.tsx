'use client';

import React from 'react';

export interface ChannelItem {
  label: string;
  valueLabel: string;
  sharePercent: number;
  colorClass: string;
}

interface ChannelSplitBarProps {
  title: string;
  summaryMetrics: { label: string; value: string }[];
  channels: ChannelItem[];
}

export function ChannelSplitBar({ title, summaryMetrics, channels }: ChannelSplitBarProps) {
  return (
    <section
      aria-label={title}
      className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900"
    >
      <div>
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">{title}</h2>

        <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
          {summaryMetrics.map((m) => (
            <div key={m.label}>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{m.label}</div>
              <div className="mt-0.5 text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                {m.value}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Multi-segment horizontal breakdown bar */}
      <div className="mt-5">
        <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800 gap-0.5">
          {channels.map((ch) => (
            <div
              key={ch.label}
              style={{ width: `${Math.max(4, ch.sharePercent)}%` }}
              className={`h-full rounded-full transition-all duration-300 ${ch.colorClass}`}
              title={`${ch.label}: ${ch.valueLabel}`}
            />
          ))}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2.5">
          {channels.map((ch) => (
            <div key={ch.label} className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className={`h-2 w-2 shrink-0 rounded-full ${ch.colorClass}`} aria-hidden="true" />
                <span className="truncate text-slate-600 dark:text-slate-300">{ch.label}</span>
              </div>
              <span className="font-semibold text-slate-900 dark:text-white tabular-nums shrink-0">
                {ch.valueLabel}
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
