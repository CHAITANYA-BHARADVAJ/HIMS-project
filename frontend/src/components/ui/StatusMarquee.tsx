import React from 'react';

export interface MarqueeItem {
  id: string;
  label: string;
  meta?: string;
  icon?: React.ReactNode;
}

interface StatusMarqueeProps {
  items: MarqueeItem[];
  className?: string;
}

/**
 * Single smooth, GPU-accelerated infinite ticker loop that pauses gracefully on hover.
 */
export function StatusMarquee({ items, className = '' }: StatusMarqueeProps) {
  if (items.length === 0) return null;

  const renderGroup = (suffix: string) =>
    items.map((item) => (
      <div
        key={`${item.id}-${suffix}`}
        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-white/10 bg-white/[0.04] backdrop-blur-md text-xs text-zinc-200 whitespace-nowrap"
      >
        {item.icon && <span className="text-teal-400 shrink-0">{item.icon}</span>}
        <span className="font-medium">{item.label}</span>
        {item.meta && (
          <span className="font-mono text-[10px] text-teal-300/90 border-l border-white/10 pl-2">
            {item.meta}
          </span>
        )}
      </div>
    ));

  return (
    <div
      className={`marquee-wrapper relative overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_10%,black_90%,transparent)] ${className}`}
    >
      <div className="marquee-track gap-2.5 pr-2.5">
        <div className="flex items-center gap-2.5 shrink-0">{renderGroup('a')}</div>
        <div className="flex items-center gap-2.5 shrink-0" aria-hidden="true">
          {renderGroup('b')}
        </div>
      </div>
    </div>
  );
}
