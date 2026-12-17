// Shared clinical motion system for HIMS Module 6 (Operate mode).
// Prioritizes fast, purposeful state continuity and strict prefers-reduced-motion parity.

export const CLINICAL_EASE = [0.16, 1, 0.3, 1];
export const CLINICAL_EXIT_EASE = [0.4, 0, 1, 1];

export const MOTION_TIMING = {
  immediate: 0.13,
  routine: 0.18,
  overlayEnter: 0.22,
  overlayExit: 0.14,
  progress: 0.36,
  focalSeal: 0.56,
};

export function getOverlayBackdropVariants(shouldReduceMotion) {
  return {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: { duration: shouldReduceMotion ? 0.12 : 0.18, ease: 'easeOut' },
    },
    exit: {
      opacity: 0,
      transition: { duration: shouldReduceMotion ? 0.1 : 0.14, ease: CLINICAL_EXIT_EASE },
    },
  };
}

export function getOverlayPanelVariants(shouldReduceMotion) {
  if (shouldReduceMotion) {
    return {
      hidden: { opacity: 0 },
      visible: { opacity: 1, transition: { duration: 0.14, ease: 'easeOut' } },
      exit: { opacity: 0, transition: { duration: 0.1, ease: 'easeIn' } },
    };
  }

  return {
    hidden: { opacity: 0, scale: 0.97, y: 10 },
    visible: {
      opacity: 1,
      scale: 1,
      y: 0,
      transition: { duration: MOTION_TIMING.overlayEnter, ease: CLINICAL_EASE },
    },
    exit: {
      opacity: 0,
      scale: 0.98,
      y: 6,
      transition: { duration: MOTION_TIMING.overlayExit, ease: CLINICAL_EXIT_EASE },
    },
  };
}

export function getDrawerVariants(shouldReduceMotion) {
  if (shouldReduceMotion) {
    return {
      hidden: { opacity: 0 },
      visible: { opacity: 1, transition: { duration: 0.14, ease: 'easeOut' } },
      exit: { opacity: 0, transition: { duration: 0.1, ease: 'easeIn' } },
    };
  }

  return {
    hidden: { x: '-100%', opacity: 0.9 },
    visible: {
      x: 0,
      opacity: 1,
      transition: { duration: 0.22, ease: CLINICAL_EASE },
    },
    exit: {
      x: '-100%',
      opacity: 0.9,
      transition: { duration: 0.16, ease: CLINICAL_EXIT_EASE },
    },
  };
}

export function getRowRevealProps(shouldReduceMotion) {
  if (shouldReduceMotion) {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1, transition: { duration: 0.12 } },
      exit: { opacity: 0, transition: { duration: 0.09 } },
    };
  }

  return {
    initial: { opacity: 0, y: 6 },
    animate: {
      opacity: 1,
      y: 0,
      transition: { duration: MOTION_TIMING.routine, ease: CLINICAL_EASE },
    },
    exit: {
      opacity: 0,
      y: -4,
      transition: { duration: 0.11, ease: CLINICAL_EXIT_EASE },
    },
  };
}
