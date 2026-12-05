import React, { useRef } from 'react';

export interface SpotlightCardProps extends React.HTMLAttributes<HTMLDivElement> {
  surface?: 'default' | 'glass' | 'obsidian';
  interactive?: boolean;
  spotlightColor?: string;
  children: React.ReactNode;
}

/**
 * Spatial Bento Card with cursor-tracking radial spotlight driven purely via CSS custom
 * properties (--mx / --my) updated on the DOM ref to avoid React re-renders.
 */
export function SpotlightCard({
  surface = 'default',
  interactive = false,
  spotlightColor,
  className = '',
  style,
  children,
  onPointerMove,
  onPointerLeave,
  ...rest
}: SpotlightCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = cardRef.current;
    if (el) {
      const rect = el.getBoundingClientRect();
      el.style.setProperty('--mx', `${e.clientX - rect.left}px`);
      el.style.setProperty('--my', `${e.clientY - rect.top}px`);
    }
    onPointerMove?.(e);
  };

  const handlePointerLeave = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = cardRef.current;
    if (el) {
      el.style.setProperty('--mx', '50%');
      el.style.setProperty('--my', '50%');
    }
    onPointerLeave?.(e);
  };

  const surfaceClass =
    surface === 'glass'
      ? 'glass-surface'
      : surface === 'obsidian'
        ? 'bg-[#0c0c0f] text-white border border-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
        : 'bg-[var(--bg-surface)] border border-[var(--border-subtle)]';

  const interactiveClass = interactive
    ? 'hover:-translate-y-0.5 hover:border-[var(--border-strong)] active:scale-[0.995]'
    : '';

  return (
    <div
      ref={cardRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      style={
        spotlightColor
          ? ({ ...style, '--spotlight-color': spotlightColor } as React.CSSProperties)
          : style
      }
      className={`spotlight-card bento-container rounded-xl ${surfaceClass} ${interactiveClass} ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
}
