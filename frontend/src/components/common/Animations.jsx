import React from 'react';
import { useReducedMotion } from 'framer-motion';

/** Animated number that counts up from 0 to `value` (respects reduced motion) */
export function AnimatedCounter({ value, prefix = '', suffix = '', duration = 0.28, decimals = 0, className = '' }) {
  const shouldReduceMotion = useReducedMotion();
  const [display, setDisplay] = React.useState(0);

  React.useEffect(() => {
    const target = typeof value === 'number' ? value : parseFloat(value) || 0;
    if (target === 0 || shouldReduceMotion) {
      setDisplay(target);
      return;
    }

    const startTime = Date.now();
    const durationMs = duration * 1000;
    let rafId = null;

    const animate = () => {
      const elapsed = Date.now() - startTime;
      const progress = Math.min(elapsed / durationMs, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(target * eased);
      if (progress < 1) {
        rafId = requestAnimationFrame(animate);
      }
    };

    rafId = requestAnimationFrame(animate);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [value, duration, shouldReduceMotion]);

  const formatted = display.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

  return <span className={className}>{prefix}{formatted}{suffix}</span>;
}

/** Skeleton loading placeholder */
export function Skeleton({ className = '', rounded = 'rounded-md' }) {
  return <div aria-hidden="true" className={`animate-shimmer ${rounded} ${className}`} />;
}

/** Skeleton for a stats cell */
export function StatCardSkeleton() {
  return (
    <div aria-hidden="true" className="p-4 sm:p-5">
      <Skeleton className="h-3.5 w-24 mb-3" />
      <Skeleton className="h-7 w-28 mb-2" />
      <Skeleton className="h-3 w-20" />
    </div>
  );
}

/** Skeleton for a table row */
export function TableRowSkeleton({ cols = 5 }) {
  return (
    <tr aria-hidden="true">
      {Array.from({ length: cols }).map((_, i) => (
        <td key={i} className="px-4 py-3.5">
          <Skeleton className="h-4 w-full" />
        </td>
      ))}
    </tr>
  );
}

/** Unified loading skeleton for portal workspaces */
export function PortalLoadingSkeleton({ label = 'Loading workspace', rows = 5 }) {
  return (
    <div role="status" aria-busy="true" aria-label={label} className="space-y-5">
      <div className="metric-strip">
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
      </div>
      <div className="panel-card space-y-4">
        <div className="flex items-center justify-between">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-8 w-28" />
        </div>
        <div className="divide-y divide-slate-100 border-t border-slate-100">
          {Array.from({ length: rows }).map((_, i) => (
            <div key={i} className="py-3.5 flex items-center justify-between gap-4">
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-4 w-1/4" />
              <Skeleton className="h-6 w-20" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Page transition wrapper */
export function PageTransition({ children, className = '' }) {
  return <div className={className}>{children}</div>;
}

/** Empty state placeholder */
export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
      {Icon && (
        <div className="w-11 h-11 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center mb-3">
          <Icon className="w-5 h-5 text-slate-500" aria-hidden="true" />
        </div>
      )}
      <h2 className="text-sm font-semibold text-slate-900 mb-1">{title}</h2>
      {description && <p className="text-slate-600 text-xs sm:text-sm mb-4 max-w-sm">{description}</p>}
      {action}
    </div>
  );
}
