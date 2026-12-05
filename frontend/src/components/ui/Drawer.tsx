import React, { useEffect } from 'react';
import { X } from '@phosphor-icons/react';

interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  widthClass?: string;
  printable?: boolean;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  widthClass = 'max-w-xl',
  printable = false,
  children,
  footer,
}: DrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className={`${
        printable ? 'drawer-printable-overlay' : 'no-print'
      } fixed inset-0 z-40 flex justify-end`}
    >
      <div
        className="no-print fixed inset-0 bg-black/35 backdrop-blur-xs transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`${
          printable ? 'drawer-printable-panel' : 'sm:rounded-l-2xl shadow-2xl'
        } relative z-10 flex h-full w-full ${widthClass} flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-surface)]`}
      >
        <header className="no-print flex items-start justify-between gap-4 border-b border-[var(--border-subtle)] px-6 py-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
            aria-label="Close panel"
          >
            <X className="h-4 w-4" weight="bold" />
          </button>
        </header>

        <div
          className={`${
            printable ? 'drawer-printable-body' : ''
          } flex-1 overflow-y-auto px-6 py-5`}
        >
          {children}
        </div>

        {footer && (
          <footer className="no-print flex items-center justify-end gap-2.5 border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-6 py-3.5">
            {footer}
          </footer>
        )}
      </aside>
    </div>
  );
}
