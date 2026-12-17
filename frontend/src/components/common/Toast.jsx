import React, { createContext, useContext, useState, useCallback, useMemo, useRef, useEffect } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { CheckCircle2, XCircle, AlertTriangle, Info, X } from 'lucide-react';
import { CLINICAL_EASE, CLINICAL_EXIT_EASE } from '../../utils/motionTokens';

const ToastContext = createContext(null);

const ICONS = {
  success: CheckCircle2,
  error: XCircle,
  warning: AlertTriangle,
  info: Info,
};

const STYLES = {
  success: 'bg-emerald-50 border-emerald-200 text-emerald-900',
  error: 'bg-red-50 border-red-200 text-red-900',
  warning: 'bg-amber-50 border-amber-200 text-amber-900',
  info: 'bg-blue-50 border-blue-200 text-blue-900',
};

const ICON_STYLES = {
  success: 'text-emerald-600',
  error: 'text-red-600',
  warning: 'text-amber-600',
  info: 'text-blue-600',
};

const PROGRESS_STYLES = {
  success: 'bg-emerald-500',
  error: 'bg-red-500',
  warning: 'bg-amber-500',
  info: 'bg-blue-500',
};

let toastId = 0;

function Toast({ toast, onDismiss }) {
  const shouldReduceMotion = useReducedMotion();
  const Icon = ICONS[toast.type] || Info;
  const isAssertive = toast.type === 'error' || toast.type === 'warning';

  return (
    <motion.div
      layout={!shouldReduceMotion}
      role={isAssertive ? 'alert' : 'status'}
      initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, x: 24, scale: 0.98 }}
      animate={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, x: 0, scale: 1 }}
      exit={
        shouldReduceMotion
          ? { opacity: 0, transition: { duration: 0.1 } }
          : { opacity: 0, x: 20, scale: 0.98, transition: { duration: 0.14, ease: CLINICAL_EXIT_EASE } }
      }
      transition={{ duration: shouldReduceMotion ? 0.12 : 0.2, ease: CLINICAL_EASE }}
      className={`relative flex items-start gap-3 px-4 py-3 rounded-lg border shadow-lg max-w-sm overflow-hidden ${STYLES[toast.type]}`}
    >
      <Icon className={`w-5 h-5 mt-0.5 flex-shrink-0 ${ICON_STYLES[toast.type]}`} aria-hidden="true" />
      <div className="flex-1 min-w-0">
        {toast.title && <p className="font-bold text-sm">{toast.title}</p>}
        <p className="text-xs sm:text-sm leading-snug">{toast.message}</p>
      </div>
      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        aria-label="Dismiss notification"
        className="flex-shrink-0 min-w-[44px] min-h-[44px] inline-flex items-center justify-center p-2 -mr-2 -mt-2 rounded-lg text-slate-600 hover:bg-black/10 hover:text-slate-900 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
      >
        <X className="w-4 h-4" aria-hidden="true" />
      </button>

      {toast.duration > 0 && !shouldReduceMotion && (
        <motion.div
          aria-hidden="true"
          className={`absolute bottom-0 left-0 right-0 h-0.5 origin-left ${PROGRESS_STYLES[toast.type]}`}
          initial={{ scaleX: 1 }}
          animate={{ scaleX: 0 }}
          transition={{ duration: toast.duration / 1000, ease: 'linear' }}
        />
      )}
    </motion.div>
  );
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timersRef = useRef(new Map());

  useEffect(() => {
    return () => {
      timersRef.current.forEach((timerId) => clearTimeout(timerId));
      timersRef.current.clear();
    };
  }, []);

  const dismiss = useCallback((id) => {
    const timerId = timersRef.current.get(id);
    if (timerId) {
      clearTimeout(timerId);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback(
    ({ type = 'info', title, message, duration = 4500 }) => {
      const id = ++toastId;
      setToasts((prev) => [...prev, { id, type, title, message, duration }]);
      if (duration > 0) {
        const timerId = setTimeout(() => {
          timersRef.current.delete(id);
          setToasts((prev) => prev.filter((t) => t.id !== id));
        }, duration);
        timersRef.current.set(id, timerId);
      }
      return id;
    },
    []
  );

  const toastApi = useMemo(() => {
    const fn = (opts) => addToast(opts);
    fn.success = (message, title) => addToast({ type: 'success', message, title });
    fn.error = (message, title) => addToast({ type: 'error', message, title });
    fn.warning = (message, title) => addToast({ type: 'warning', message, title });
    fn.info = (message, title) => addToast({ type: 'info', message, title });
    return fn;
  }, [addToast]);

  return (
    <ToastContext.Provider value={toastApi}>
      {children}
      <div
        aria-live="polite"
        aria-label="Notifications"
        className="fixed bottom-4 right-4 left-4 sm:left-auto z-[9999] flex flex-col items-end gap-2 no-print pointer-events-none"
      >
        <AnimatePresence mode="popLayout">
          {toasts.map((t) => (
            <div key={t.id} className="pointer-events-auto">
              <Toast toast={t} onDismiss={dismiss} />
            </div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}
