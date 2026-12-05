import React from 'react';
import { ArrowClockwise, WarningCircle } from '@phosphor-icons/react';
import { Button } from './Button';

export function TableSkeleton({ rows = 5, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="w-full overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
      <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 py-3">
        <div className="h-3.5 w-48 animate-pulse rounded bg-[var(--border-strong)]/60" />
      </div>
      <div className="divide-y divide-[var(--border-subtle)]">
        {Array.from({ length: rows }).map((_, r) => (
          <div key={r} className="grid gap-4 px-4 py-3.5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
            {Array.from({ length: cols }).map((__, c) => (
              <div
                key={c}
                className="h-3.5 animate-pulse rounded bg-[var(--bg-subtle)]"
                style={{ width: `${65 + ((r + c) % 3) * 12}%` }}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function CardSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
        >
          <div className="h-3 w-24 animate-pulse rounded bg-[var(--bg-subtle)]" />
          <div className="mt-3 h-6 w-16 animate-pulse rounded bg-[var(--bg-subtle)]" />
          <div className="mt-2 h-3 w-32 animate-pulse rounded bg-[var(--bg-subtle)]" />
        </div>
      ))}
    </div>
  );
}

export function ErrorBanner({
  title = 'Unable to load data',
  error,
  onRetry,
}: {
  title?: string;
  error: unknown;
  onRetry?: () => void;
}) {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
      ? error
      : 'An unexpected error occurred.';

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-rose-200 bg-rose-50/70 p-4 text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-2.5">
        <WarningCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" weight="fill" />
        <div>
          <p className="text-sm font-medium">{title}</p>
          <p className="mt-0.5 text-xs opacity-90">{message}</p>
        </div>
      </div>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          <ArrowClockwise className="h-3.5 w-3.5" weight="bold" />
          Retry
        </Button>
      )}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon?: React.ComponentType<{ className?: string; weight?: 'regular' | 'bold' }>;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] px-6 py-12 text-center">
      {Icon && (
        <div className="mb-3 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-2.5 text-[var(--text-secondary)]">
          <Icon className="h-5 w-5" weight="regular" />
        </div>
      )}
      <h3 className="text-sm font-semibold text-[var(--text-primary)]">{title}</h3>
      <p className="mt-1 max-w-md text-xs leading-relaxed text-[var(--text-secondary)]">
        {description}
      </p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
