import { NavigateFunction, NavigateOptions, To } from 'react-router-dom';

type DocumentWithVT = Document & {
  startViewTransition?: (callback: () => void | Promise<void>) => {
    finished: Promise<void>;
  };
};

/**
 * Navigates via the native View Transitions API when supported and reduced-motion is off,
 * gracefully falling back to standard React Router navigation elsewhere.
 */
export function navigateWithTransition(
  navigate: NavigateFunction,
  to: To,
  options?: NavigateOptions
) {
  if (typeof window === 'undefined') {
    navigate(to, options);
    return;
  }

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const doc = document as DocumentWithVT;

  if (!reducedMotion && typeof doc.startViewTransition === 'function') {
    doc.startViewTransition(() => {
      navigate(to, options);
    });
    return;
  }

  navigate(to, options);
}
