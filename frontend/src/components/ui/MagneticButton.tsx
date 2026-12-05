import React, { useRef } from 'react';
import { CircleNotch } from '@phosphor-icons/react';

export interface MagneticButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'obsidian' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  magneticRadius?: number;
  loading?: boolean;
  secondaryLabel?: string;
}

/**
 * Tactile spring button with pointer-driven magnetic pull within bounds (DOM ref only,
 * no state re-renders) and optional hover reveal label.
 */
export function MagneticButton({
  variant = 'primary',
  size = 'md',
  magneticRadius = 7,
  loading = false,
  secondaryLabel,
  disabled,
  className = '',
  children,
  onPointerMove,
  onPointerLeave,
  ...rest
}: MagneticButtonProps) {
  const btnRef = useRef<HTMLButtonElement>(null);

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const el = btnRef.current;
    if (
      el &&
      !disabled &&
      !loading &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      const rect = el.getBoundingClientRect();
      const relX = (e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
      const relY = (e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
      const tx = Math.max(-1, Math.min(1, relX)) * magneticRadius;
      const ty = Math.max(-1, Math.min(1, relY)) * (magneticRadius * 0.7);
      el.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0)`;
    }
    onPointerMove?.(e);
  };

  const handlePointerLeave = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (btnRef.current) {
      btnRef.current.style.transform = 'translate3d(0, 0, 0)';
    }
    onPointerLeave?.(e);
  };

  const variantClasses: Record<NonNullable<MagneticButtonProps['variant']>, string> = {
    primary:
      'bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] shadow-[0_6px_20px_-6px_rgba(15,118,110,0.55)] border border-transparent',
    secondary:
      'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]',
    obsidian:
      'bg-[#141418] text-white border border-white/15 hover:bg-[#1d1d24] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]',
    ghost:
      'bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] border border-transparent',
  };

  const sizeClasses: Record<NonNullable<MagneticButtonProps['size']>, string> = {
    sm: 'h-8 px-3 text-xs rounded-lg',
    md: 'h-9 px-4 text-sm rounded-lg',
    lg: 'h-11 px-5 text-sm rounded-xl',
  };

  return (
    <button
      ref={btnRef}
      disabled={disabled || loading}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`group relative inline-flex items-center justify-center gap-2 font-medium overflow-hidden transition-[transform,background-color,border-color,box-shadow] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.97] disabled:opacity-50 disabled:cursor-not-allowed ${variantClasses[variant]} ${sizeClasses[size]} ${className}`}
      {...rest}
    >
      {loading && <CircleNotch size={15} className="animate-spin shrink-0" />}
      {secondaryLabel && !loading ? (
        <span className="relative inline-flex flex-col h-[1.25em] overflow-hidden leading-[1.25em]">
          <span className="inline-flex items-center gap-2 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:-translate-y-full">
            {children}
          </span>
          <span
            aria-hidden="true"
            className="inline-flex items-center gap-2 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:-translate-y-full"
          >
            {secondaryLabel}
          </span>
        </span>
      ) : (
        <span className="inline-flex items-center gap-2">{children}</span>
      )}
    </button>
  );
}
