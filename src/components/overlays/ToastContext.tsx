'use client';

// Centralized accessible toast queue with hover/focus pause and max-3 stack.
// Design Ref: §6.2, §8.2, §13.1

import * as React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ToastItem, type ToastMessage } from '@/components/ui/feedback';
import { MOTION_EASE_ENTER, MOTION_EASE_EXIT } from '@/components/motion/content-transition';

export type ToastTone = ToastMessage['tone'];

export interface ToastInput {
  tone: ToastTone;
  title: string;
  message?: string;
  description?: string;
  durationMs?: number;
}

interface InternalToast extends ToastMessage {
  durationMs: number;
}

export interface ToastContextValue {
  toast: (input: ToastInput) => string;
  dismissToast: (id: string) => void;
  clearToasts: () => void;
}

const DEFAULT_DURATION_MS: Record<ToastTone, number> = {
  success: 5000,
  info: 6000,
  warning: 8000,
  danger: 8000,
};

const MAX_VISIBLE_TOASTS = 3;

const ToastContext = React.createContext<ToastContextValue | null>(null);

let toastSeq = 0;

function ManagedToast({
  item,
  onDismiss,
}: {
  item: InternalToast;
  onDismiss: (id: string) => void;
}) {
  const reduce = useReducedMotion();
  const [paused, setPaused] = React.useState(false);
  const remainingRef = React.useRef(item.durationMs);
  const startedAtRef = React.useRef<number>(Date.now());

  React.useEffect(() => {
    if (paused || item.durationMs <= 0) return;

    startedAtRef.current = Date.now();
    const timer = window.setTimeout(() => {
      onDismiss(item.id);
    }, Math.max(200, remainingRef.current));

    return () => {
      window.clearTimeout(timer);
      const elapsed = Date.now() - startedAtRef.current;
      remainingRef.current = Math.max(0, remainingRef.current - elapsed);
    };
  }, [paused, item.id, item.durationMs, onDismiss]);

  return (
    <motion.div
      layout={!reduce}
      initial={reduce ? { opacity: 1 } : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={
        reduce
          ? { opacity: 0, transition: { duration: 0 } }
          : {
              opacity: 0,
              y: 6,
              transition: { duration: 0.12, ease: MOTION_EASE_EXIT },
            }
      }
      transition={{
        duration: reduce ? 0 : 0.16,
        ease: MOTION_EASE_ENTER,
      }}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="pointer-events-auto w-full max-w-[360px]"
    >
      <ToastItem toast={item} onDismiss={onDismiss} />
    </motion.div>
  );
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = React.useState<InternalToast[]>([]);

  const dismissToast = React.useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const clearToasts = React.useCallback(() => {
    setToasts([]);
  }, []);

  const toast = React.useCallback((input: ToastInput): string => {
    toastSeq += 1;
    const id = `toast-${Date.now()}-${toastSeq}`;
    const durationMs = input.durationMs ?? DEFAULT_DURATION_MS[input.tone];
    const nextItem: InternalToast = {
      id,
      tone: input.tone,
      title: input.title,
      description: input.message ?? input.description,
      durationMs,
    };

    setToasts((prev) => [...prev.slice(-(MAX_VISIBLE_TOASTS - 1)), nextItem]);
    return id;
  }, []);

  const value = React.useMemo<ToastContextValue>(
    () => ({ toast, dismissToast, clearToasts }),
    [toast, dismissToast, clearToasts],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-label="Notifikasi sistem"
        className="pointer-events-none fixed right-4 bottom-4 left-4 z-[var(--z-toast)] flex flex-col items-end gap-2.5 pb-[env(safe-area-inset-bottom)] md:right-6 md:bottom-6 md:left-auto"
      >
        <AnimatePresence initial={false}>
          {toasts.map((item) => (
            <ManagedToast key={item.id} item={item} onDismiss={dismissToast} />
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = React.useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast harus dipanggil di dalam ToastProvider.');
  }
  return ctx;
}
