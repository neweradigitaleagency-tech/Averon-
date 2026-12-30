'use client';

import React from 'react';
import Image from 'next/image';
import { cn } from '@/lib/utils';

const FULL_LOGO_SRC = '/assets/aistudio/file_00000000e62c91f4aa749366822df4d8_ff04d855.png';
const ICON_LOGO_SRC = '/pwa-192x192.png';

interface AveronLogoProps {
  variant?: 'full' | 'icon';
  className?: string;
}

/**
 * Renders the Averon brand logo directly from the uploaded asset.
 * - `full`: displays the complete "A Averon" lockup in a rounded black plate for high contrast in light & dark modes.
 * - `icon`: displays the cropped "A" emblem derived pixel-faithfully from the same logo asset.
 */
export function AveronLogo({ variant = 'full', className }: AveronLogoProps) {
  if (variant === 'icon') {
    return (
      <div
        className={cn(
          'relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-black ring-1 ring-slate-900/10 dark:ring-white/10',
          className
        )}
      >
        <Image
          src={ICON_LOGO_SRC}
          alt="Averon"
          width={36}
          height={36}
          referrerPolicy="no-referrer"
          className="h-full w-full object-contain"
          priority
        />
      </div>
    );
  }

  return (
    <div
      className={cn(
        'inline-flex shrink-0 items-center rounded-xl bg-black px-2.5 py-1.5 ring-1 ring-slate-900/10 dark:ring-white/10',
        className
      )}
    >
      <div className="relative aspect-[1094/252] w-[112px] overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={FULL_LOGO_SRC}
          alt="Averon"
          draggable={false}
          referrerPolicy="no-referrer"
          className="pointer-events-none absolute max-w-none w-[140.402%] h-[406.349%] -left-[21.024%] -top-[138.889%] select-none"
        />
      </div>
    </div>
  );
}
