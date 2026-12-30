'use client';

import React from 'react';

interface ArcGaugeCardProps {
  title: string;
  value: string;
  caption: string;
  percentage: number; // 0..100
  footerLabel: string;
  footerValue: string;
}

export function ArcGaugeCard({
  title,
  value,
  caption,
  percentage,
  footerLabel,
  footerValue,
}: ArcGaugeCardProps) {
  const clamped = Math.max(0, Math.min(100, percentage));
  const radius = 72;
  const circumference = Math.PI * radius; // semi-circle arc length
  const dashOffset = circumference - (clamped / 100) * circumference;

  return (
    <section
      aria-label={title}
      className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900"
    >
      <h2 className="text-sm font-semibold text-slate-900 dark:text-white">{title}</h2>

      <div className="relative my-3 flex flex-col items-center justify-center">
        <svg viewBox="0 0 180 105" className="w-48 overflow-visible" role="img" aria-label={`${title}: ${value}`}>
          <path
            d="M 18 90 A 72 72 0 0 1 162 90"
            fill="none"
            stroke="currentColor"
            className="text-slate-200 dark:text-slate-800"
            strokeWidth="10"
            strokeLinecap="round"
          />
          <path
            d="M 18 90 A 72 72 0 0 1 162 90"
            fill="none"
            stroke="#10b981"
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className="transition-all duration-500 ease-out"
          />
        </svg>

        <div className="absolute bottom-2 text-center">
          <div className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tabular-nums">
            {value}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">{caption}</div>
        </div>
      </div>

      <div className="flex items-center justify-between border-t border-dashed border-slate-200 pt-3 text-xs dark:border-slate-800">
        <span className="text-slate-500 dark:text-slate-400">{footerLabel}</span>
        <span className="font-semibold text-slate-900 dark:text-white tabular-nums">{footerValue}</span>
      </div>
    </section>
  );
}
