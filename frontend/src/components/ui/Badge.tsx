import React from 'react';

export type BadgeTone =
  | 'neutral'
  | 'teal'
  | 'blue'
  | 'green'
  | 'amber'
  | 'red'
  | 'purple';

const TONE_MAP: Record<BadgeTone, string> = {
  neutral:
    'bg-zinc-100 text-zinc-700 border-zinc-200 dark:bg-zinc-800/80 dark:text-zinc-300 dark:border-zinc-700/70',
  teal: 'bg-teal-50 text-teal-800 border-teal-200/80 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800/60',
  blue: 'bg-[#E1F3FE] text-[#1F6C9F] border-sky-200/70 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/60',
  green:
    'bg-[#EDF3EC] text-[#346538] border-emerald-200/70 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/60',
  amber:
    'bg-[#FBF3DB] text-[#956400] border-amber-200/70 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/60',
  red: 'bg-[#FDEBEC] text-[#9F2F2D] border-rose-200/70 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/60',
  purple:
    'bg-violet-50 text-violet-800 border-violet-200/70 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800/60',
};

export function Badge({
  children,
  tone = 'neutral',
  mono = false,
  className = '',
}: {
  children: React.ReactNode;
  tone?: BadgeTone;
  mono?: boolean;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium tracking-wide whitespace-nowrap ${
        mono ? 'font-mono' : ''
      } ${TONE_MAP[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export function statusTone(status: string): BadgeTone {
  switch (status) {
    case 'scheduled':
    case 'issued':
    case 'pending':
      return 'blue';
    case 'checked_in':
    case 'sample_collected':
    case 'partially_paid':
    case 'urgent':
    case 'referred':
      return 'amber';
    case 'in_progress':
    case 'processing':
    case 'open':
      return 'teal';
    case 'completed':
    case 'resulted':
    case 'delivered':
    case 'paid':
    case 'active':
    case 'available':
      return 'green';
    case 'cancelled':
    case 'no_show':
    case 'stat':
    case 'emergency':
    case 'abnormal':
    case 'low_stock':
    case 'expired':
      return 'red';
    case 'draft':
    case 'routine':
    default:
      return 'neutral';
  }
}

export function formatStatusLabel(status: string): string {
  return status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}
