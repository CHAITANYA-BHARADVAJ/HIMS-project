import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { CheckCircle, Info, WarningCircle, X } from '@phosphor-icons/react';

export type ToastType = 'success' | 'error' | 'info' | 'warning';

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  type: ToastType;
}

interface ToastContextValue {
  pushToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

interface SonnerToastRowProps {
  toast: ToastItem;
  reverseIndex: number;
  expanded: boolean;
  onDismiss: (id: string) => void;
}

function SonnerToastRow({
  toast,
  reverseIndex,
  expanded,
  onDismiss,
}: SonnerToastRowProps) {
  const rowRef = useRef<HTMLDivElement>(null);
  const startXRef = useRef<number | null>(null);
  const offsetXRef = useRef<number>(0);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    startXRef.current = e.clientX;
    offsetXRef.current = 0;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (startXRef.current === null || !rowRef.current) return;
    const dx = Math.max(-24, e.clientX - startXRef.current);
    offsetXRef.current = dx;
    rowRef.current.style.transition = 'none';
    rowRef.current.style.transform = `translate3d(${dx}px, 0, 0)`;
    rowRef.current.style.opacity = `${Math.max(0.2, 1 - Math.abs(dx) / 160)}`;
  };

  const resetOrDismiss = () => {
    const el = rowRef.current;
    if (offsetXRef.current > 72) {
      onDismiss(toast.id);
      return;
    }
    if (el) {
      el.style.transition = '';
      el.style.transform = '';
      el.style.opacity = '';
    }
    startXRef.current = null;
    offsetXRef.current = 0;
  };

  const styles = {
    success:
      'border-emerald-500/25 dark:border-emerald-400/25 text-[var(--text-primary)]',
    error: 'border-rose-500/30 dark:border-rose-400/30 text-[var(--text-primary)]',
    warning:
      'border-amber-500/30 dark:border-amber-400/25 text-[var(--text-primary)]',
    info: 'border-[var(--border-subtle)] text-[var(--text-primary)]',
  }[toast.type];

  const Icon = {
    success: CheckCircle,
    error: WarningCircle,
    warning: WarningCircle,
    info: Info,
  }[toast.type];

  const iconColor = {
    success: 'text-emerald-600 dark:text-emerald-400',
    error: 'text-rose-600 dark:text-rose-400',
    warning: 'text-amber-600 dark:text-amber-400',
    info: 'text-[var(--accent)]',
  }[toast.type];

  const stackedScale = Math.max(0.86, 1 - reverseIndex * 0.05);
  const stackedOffset = expanded ? reverseIndex * -68 : reverseIndex * -10;
  const stackedOpacity = expanded ? 1 : Math.max(0.55, 1 - reverseIndex * 0.16);

  return (
    <div
      ref={rowRef}
      role="status"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={resetOrDismiss}
      onPointerCancel={resetOrDismiss}
      style={{
        transform: `translate3d(0, ${stackedOffset}px, 0) scale(${expanded ? 1 : stackedScale})`,
        opacity: stackedOpacity,
        zIndex: 50 - reverseIndex,
      }}
      className={`pointer-events-auto absolute bottom-0 right-0 w-full cursor-grab active:cursor-grabbing touch-pan-y select-none flex items-start gap-3 rounded-xl glass-elevated border px-3.5 py-3 transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${styles}`}
    >
      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`} weight="fill" />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-semibold leading-snug text-[var(--text-primary)]">
          {toast.title}
        </p>
        {toast.description && (
          <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
            {toast.description}
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        className="rounded-md p-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
        aria-label="Dismiss notification"
      >
        <X className="h-3.5 w-3.5" weight="bold" />
      </button>
    </div>
  );
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [expanded, setExpanded] = useState(false);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (toast: Omit<ToastItem, 'id'>) => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
      window.setTimeout(() => {
        dismissToast(id);
      }, 4800);
    },
    [dismissToast]
  );

  return (
    <ToastContext.Provider value={{ pushToast, dismissToast }}>
      {children}
      <div
        aria-live="polite"
        onMouseEnter={() => setExpanded(true)}
        onMouseLeave={() => setExpanded(false)}
        className="no-print fixed bottom-20 sm:bottom-5 right-4 sm:right-5 z-50 h-16 w-[calc(100vw-2rem)] max-w-sm pointer-events-none"
      >
        {toasts.map((toast, idx) => (
          <SonnerToastRow
            key={toast.id}
            toast={toast}
            reverseIndex={toasts.length - 1 - idx}
            expanded={expanded}
            onDismiss={dismissToast}
          />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}
