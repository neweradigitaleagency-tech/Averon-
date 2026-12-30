'use client';

import React from 'react';
import { motion } from 'motion/react';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { cn } from '@/lib/utils';

interface MetricCardProps {
  title: string;
  value: string;
  deltaText?: string;
  trend?: 'up' | 'down' | 'neutral';
  subtitle: string;
  index?: number;
  onClick?: () => void;
}

export function MetricCard({
  title,
  value,
  deltaText,
  trend = 'up',
  subtitle,
  index = 0,
  onClick,
}: MetricCardProps) {
  const isUp = trend === 'up';
  const isDown = trend === 'down';

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, delay: index * 0.03, ease: [0.16, 1, 0.3, 1] }}
      onClick={onClick}
      className={cn(
        'group rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 transition-colors dark:border-slate-800 dark:bg-slate-900',
        onClick && 'cursor-pointer hover:border-slate-300 dark:hover:border-slate-700'
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-xs font-medium text-slate-500 dark:text-slate-400">
          {title}
        </span>
        {deltaText && (
          <span
            className={cn(
              'inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular-nums shrink-0',
              isUp && 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400',
              isDown && 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-400',
              !isUp && !isDown && 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
            )}
          >
            {deltaText}
          </span>
        )}
      </div>

      <div className="mt-2.5 flex items-baseline gap-2">
        <span className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white tabular-nums">
          {value}
        </span>
        {deltaText && (isUp || isDown) && (
          <span
            aria-hidden="true"
            className={cn(
              'inline-flex h-5 w-5 items-center justify-center rounded-full',
              isUp
                ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/70 dark:text-emerald-400'
                : 'bg-rose-50 text-rose-600 dark:bg-rose-950/70 dark:text-rose-400'
            )}
          >
            {isUp ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
          </span>
        )}
      </div>

      <p className="mt-2 truncate text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
    </motion.div>
  );
}
