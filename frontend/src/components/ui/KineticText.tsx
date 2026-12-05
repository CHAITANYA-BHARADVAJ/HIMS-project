import { useEffect, useRef, useState } from 'react';

interface KineticTextProps {
  text: string;
  as?: 'h1' | 'h2' | 'span' | 'p';
  scrambleOnHover?: boolean;
  className?: string;
}

const SCRAMBLE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

/**
 * Kinetic headline/wordmark with restrained letter-reveal and optional clinical monospace
 * character settle effect on hover. Respects prefers-reduced-motion.
 */
export function KineticText({
  text,
  as: Tag = 'span',
  scrambleOnHover = false,
  className = '',
}: KineticTextProps) {
  const [rendered, setRendered] = useState(text);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    setRendered(text);
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
    };
  }, [text]);

  const triggerScramble = () => {
    if (!scrambleOnHover) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (timerRef.current !== null) window.clearInterval(timerRef.current);

    let frame = 0;
    const totalFrames = Math.max(text.length, 10);
    timerRef.current = window.setInterval(() => {
      frame += 1;
      const resolvedCount = Math.floor((frame / totalFrames) * text.length);
      const next = text
        .split('')
        .map((ch, idx) => {
          if (ch === ' ') return ' ';
          if (idx < resolvedCount) return ch;
          return SCRAMBLE_CHARS[(frame + idx * 3) % SCRAMBLE_CHARS.length];
        })
        .join('');
      setRendered(next);
      if (frame >= totalFrames) {
        if (timerRef.current !== null) window.clearInterval(timerRef.current);
        timerRef.current = null;
        setRendered(text);
      }
    }, 24);
  };

  return (
    <Tag onMouseEnter={triggerScramble} className={className}>
      {rendered}
    </Tag>
  );
}
