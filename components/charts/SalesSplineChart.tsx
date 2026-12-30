'use client';

import React, { useMemo, useState } from 'react';
import { HourlyMetricPoint } from '@/types/averon';
import { formatFCFA } from '@/lib/format';

interface SalesSplineChartProps {
  title: string;
  subtitle: string;
  primaryLabel: string;
  primaryValue: string;
  primaryDelta: string;
  secondaryLabel: string;
  secondaryValue: string;
  secondaryDelta: string;
  data: HourlyMetricPoint[];
  hideFinancials?: boolean;
}

function buildSmoothPath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const cx = (p0.x + p1.x) / 2;
    d += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  return d;
}

export function SalesSplineChart({
  title,
  subtitle,
  primaryLabel,
  primaryValue,
  primaryDelta,
  secondaryLabel,
  secondaryValue,
  secondaryDelta,
  data,
  hideFinancials = false,
}: SalesSplineChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number>(Math.max(0, data.length - 2));

  const width = 640;
  const height = 210;
  const padL = 36;
  const padR = 16;
  const padT = 18;
  const padB = 28;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const { primaryPts, secondaryPts, areaPath, maxPrimary } = useMemo(() => {
    const primaries = data.map((d) => (hideFinancials ? d.orders : d.sales));
    const maxVal = Math.max(10, ...primaries) * 1.15;
    const maxSec = Math.max(5, ...data.map((d) => d.orders)) * 2.1;

    const pPts = data.map((d, idx) => {
      const val = hideFinancials ? d.orders : d.sales;
      const x = padL + (idx / Math.max(1, data.length - 1)) * innerW;
      const y = padT + innerH - (val / maxVal) * innerH;
      return { x, y };
    });

    const sPts = data.map((d, idx) => {
      const val = hideFinancials ? d.returnsOrFailed * 6 : d.orders * (maxVal / maxSec) * 0.45;
      const x = padL + (idx / Math.max(1, data.length - 1)) * innerW;
      const y = padT + innerH - Math.min(innerH * 0.85, (val / maxVal) * innerH);
      return { x, y };
    });

    const line = buildSmoothPath(pPts);
    const area =
      pPts.length > 0
        ? `${line} L ${pPts[pPts.length - 1].x} ${padT + innerH} L ${pPts[0].x} ${padT + innerH} Z`
        : '';

    return { primaryPts: pPts, secondaryPts: sPts, areaPath: area, maxPrimary: maxVal };
  }, [data, hideFinancials, innerH, innerW]);

  const activePoint = data[hoveredIdx] || data[data.length - 1];
  const activeCoord = primaryPts[hoveredIdx] || primaryPts[primaryPts.length - 1];
  const activeSecCoord = secondaryPts[hoveredIdx] || secondaryPts[secondaryPts.length - 1];

  const yTicks = [0, 0.25, 0.5, 0.75, 1];

  return (
    <section
      aria-label={title}
      className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">{title}</h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-6">
          <div>
            <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
              <span>{primaryLabel}</span>
            </div>
            <div className="mt-1 flex items-center gap-2">
              <span className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                {primaryValue}
              </span>
              <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400 tabular-nums">
                {primaryDelta}
              </span>
            </div>
          </div>

          <div>
            <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <span className="h-2 w-2 rounded-full bg-slate-300 dark:bg-slate-600" aria-hidden="true" />
              <span>{secondaryLabel}</span>
            </div>
            <div className="mt-1 flex items-center gap-2">
              <span className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                {secondaryValue}
              </span>
              <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300 tabular-nums">
                {secondaryDelta}
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="relative mt-5 w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-52 w-full select-none overflow-visible"
          role="img"
          aria-label={`${title} trend chart`}
        >
          <defs>
            <linearGradient id="averonAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10b981" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#10b981" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {/* Horizontal dashed gridlines & Y ticks */}
          {yTicks.map((ratio, i) => {
            const y = padT + innerH - ratio * innerH;
            const rawVal = maxPrimary * ratio;
            const tickLabel = hideFinancials
              ? Math.round(rawVal).toString()
              : rawVal >= 1000
                ? `${Math.round(rawVal / 1000)}k`
                : Math.round(rawVal).toString();
            return (
              <g key={i}>
                <line
                  x1={padL}
                  y1={y}
                  x2={width - padR}
                  y2={y}
                  stroke="currentColor"
                  className="text-slate-200 dark:text-slate-800"
                  strokeDasharray="3 4"
                  strokeWidth="1"
                />
                <text
                  x={padL - 8}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono tabular-nums"
                >
                  {tickLabel}
                </text>
              </g>
            );
          })}

          {/* Area under primary curve */}
          {areaPath && <path d={areaPath} fill="url(#averonAreaGrad)" />}

          {/* Secondary muted line */}
          <path
            d={buildSmoothPath(secondaryPts)}
            fill="none"
            stroke="currentColor"
            className="text-slate-300 dark:text-slate-700"
            strokeWidth="2"
            strokeLinecap="round"
          />

          {/* Primary emerald spline */}
          <path
            d={buildSmoothPath(primaryPts)}
            fill="none"
            stroke="#10b981"
            strokeWidth="2.5"
            strokeLinecap="round"
          />

          {/* Vertical guide line & active marker */}
          {activeCoord && (
            <g>
              <line
                x1={activeCoord.x}
                y1={padT}
                x2={activeCoord.x}
                y2={padT + innerH}
                stroke="currentColor"
                className="text-slate-200 dark:text-slate-700"
                strokeWidth="1"
              />
              {activeSecCoord && (
                <circle
                  cx={activeSecCoord.x}
                  cy={activeSecCoord.y}
                  r="4"
                  className="fill-slate-300 stroke-white dark:fill-slate-600 dark:stroke-slate-900"
                  strokeWidth="2"
                />
              )}
              <circle
                cx={activeCoord.x}
                cy={activeCoord.y}
                r="5.5"
                fill="#10b981"
                className="stroke-white dark:stroke-slate-900"
                strokeWidth="2.5"
              />
            </g>
          )}

          {/* X-axis time labels & invisible hover hit columns */}
          {data.map((d, idx) => {
            const pt = primaryPts[idx];
            const colWidth = innerW / Math.max(1, data.length);
            return (
              <g key={d.label}>
                <text
                  x={pt.x}
                  y={height - 6}
                  textAnchor="middle"
                  className={`text-[10px] font-medium ${
                    idx === hoveredIdx
                      ? 'fill-slate-900 dark:fill-white font-semibold'
                      : 'fill-slate-400 dark:fill-slate-500'
                  }`}
                >
                  {d.label}
                </text>
                <rect
                  x={pt.x - colWidth / 2}
                  y={padT}
                  width={colWidth}
                  height={innerH + padB}
                  fill="transparent"
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onClick={() => setHoveredIdx(idx)}
                />
              </g>
            );
          })}
        </svg>

        {/* Floating Callout Tooltip matching the reference screenshot */}
        {activePoint && activeCoord && (
          <div
            style={{
              left: `${Math.min(72, Math.max(8, (activeCoord.x / width) * 100))}%`,
              top: '14%',
            }}
            className="pointer-events-none absolute rounded-xl border border-slate-200/90 bg-white/95 px-3 py-2 shadow-lg backdrop-blur-xs transition-all duration-150 dark:border-slate-700 dark:bg-slate-800/95"
          >
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Shift Window · {activePoint.label}
            </div>
            <div className="mt-0.5 text-xs font-bold text-slate-900 dark:text-white tabular-nums">
              {hideFinancials
                ? `${activePoint.orders} orders prepared`
                : `${formatFCFA(activePoint.sales)} · ${activePoint.orders} orders`}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
