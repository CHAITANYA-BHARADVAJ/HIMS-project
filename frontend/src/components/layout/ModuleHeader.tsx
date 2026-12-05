import React from 'react';
import { SpotlightCard } from '@/components/ui/SpotlightCard';

interface ModuleHeaderProps {
  badge: string;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string; weight?: 'regular' | 'bold' | 'duotone' | 'fill' }>;
  actions?: React.ReactNode;
  stats?: Array<{ label: string; value: React.ReactNode; tone?: 'default' | 'accent' | 'warn' }>;
}

/**
 * Spatial glass/spotlight module hero bar adopting the active module's adaptive accent palette.
 */
export function ModuleHeader({
  badge,
  title,
  description,
  icon: Icon,
  actions,
  stats,
}: ModuleHeaderProps) {
  return (
    <SpotlightCard surface="glass" className="p-4 sm:p-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--accent)]/25 bg-[var(--accent-soft)] text-[var(--accent-soft-text)]">
            <Icon className="h-5 w-5" weight="duotone" />
          </div>
          <div className="min-w-0">
            <span className="inline-flex items-center rounded-full border border-[var(--accent)]/25 bg-[var(--accent-soft)] px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-[var(--accent-soft-text)]">
              {badge}
            </span>
            <h2 className="mt-1 fluid-title font-semibold text-[var(--text-primary)] truncate">
              {title}
            </h2>
            <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              {description}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 lg:justify-end">
          {stats && stats.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {stats.map((s) => (
                <div
                  key={s.label}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 px-3 py-1.5"
                >
                  <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
                    {s.label}
                  </p>
                  <p
                    className={`font-mono text-sm font-semibold tabular-nums ${
                      s.tone === 'warn'
                        ? 'text-amber-600 dark:text-amber-400'
                        : s.tone === 'accent'
                          ? 'text-[var(--accent)]'
                          : 'text-[var(--text-primary)]'
                    }`}
                  >
                    {s.value}
                  </p>
                </div>
              ))}
            </div>
          )}
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      </div>
    </SpotlightCard>
  );
}
