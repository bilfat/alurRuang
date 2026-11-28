'use client';

// Reusable responsive mobile filter drawer (Apply / Reset / Cancel — no server mutation).
// Design Ref: §10, §13.1

import * as React from 'react';
import * as RadixDialog from '@radix-ui/react-dialog';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { SlidersHorizontal, X } from 'lucide-react';
import {
  MOTION_EASE_ENTER,
  MOTION_EASE_EXIT,
} from '@/components/motion/content-transition';
import { Button } from '@/components/ui';

export interface MobileFilterDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  activeCount?: number;
  onApply: () => void;
  onReset: () => void;
  onCancel?: () => void;
  applyLabel?: string;
  resetLabel?: string;
  cancelLabel?: string;
  children: React.ReactNode;
}

export function MobileFilterDrawer({
  open,
  onOpenChange,
  title = 'Filter',
  activeCount,
  onApply,
  onReset,
  onCancel,
  applyLabel = 'Terapkan Filter',
  resetLabel = 'Reset',
  cancelLabel = 'Batal',
  children,
}: MobileFilterDrawerProps) {
  const reduce = useReducedMotion();

  const handleCancel = () => {
    onCancel?.();
    onOpenChange(false);
  };

  const handleApply = () => {
    onApply();
    onOpenChange(false);
  };

  return (
    <RadixDialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          onCancel?.();
        }
        onOpenChange(next);
      }}
    >
      <AnimatePresence>
        {open ? (
          <RadixDialog.Portal forceMount>
            <RadixDialog.Overlay asChild>
              <motion.div
                initial={reduce ? { opacity: 1 } : { opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: reduce ? 0 : 0.15 }}
                className="modal-backdrop fixed inset-0 z-[var(--z-drawer-backdrop)]"
              />
            </RadixDialog.Overlay>

            <div className="pointer-events-none fixed inset-0 z-[var(--z-drawer)] flex items-end justify-end sm:items-stretch">
              <RadixDialog.Content asChild>
                <motion.div
                  initial={reduce ? { opacity: 1 } : { y: '100%' }}
                  animate={{ y: 0 }}
                  exit={
                    reduce
                      ? { opacity: 0, transition: { duration: 0 } }
                      : {
                          y: '100%',
                          transition: { duration: 0.18, ease: MOTION_EASE_EXIT },
                        }
                  }
                  transition={{
                    duration: reduce ? 0 : 0.26,
                    ease: MOTION_EASE_ENTER,
                  }}
                  className="pointer-events-auto flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-[var(--radius-xl)] bg-[var(--surface)] shadow-[var(--shadow-3)] focus:outline-none sm:h-[100dvh] sm:max-h-[100dvh] sm:max-w-[420px] sm:rounded-none sm:border-l sm:border-[var(--border-subtle)]"
                >
                  <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-4 py-3.5 sm:px-5">
                    <div className="flex items-center gap-2.5">
                      <SlidersHorizontal
                        className="h-5 w-5 text-[var(--primary)]"
                        aria-hidden="true"
                      />
                      <RadixDialog.Title className="heading-4 text-[var(--text-primary)]">
                        {title}
                      </RadixDialog.Title>
                      {typeof activeCount === 'number' && activeCount > 0 ? (
                        <span className="tabular rounded-full bg-[var(--brand-50)] px-2 py-0.5 text-[12px] font-semibold text-[var(--brand-800)]">
                          {activeCount}
                        </span>
                      ) : null}
                      <RadixDialog.Description className="sr-only">
                        Atur kriteria penyaringan daftar tanpa mengubah data server.
                      </RadixDialog.Description>
                    </div>

                    <button
                      type="button"
                      aria-label="Tutup panel filter"
                      onClick={handleCancel}
                      className="inline-flex h-[44px] w-[44px] cursor-pointer items-center justify-center rounded-[var(--radius-md)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                    >
                      <X className="h-5 w-5" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-5">
                    {children}
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-t border-[var(--border-subtle)] bg-[var(--surface)] px-4 pt-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))] sm:px-5">
                    <Button variant="ghost" onClick={onReset}>
                      {resetLabel}
                    </Button>
                    <div className="flex items-center gap-2">
                      <Button variant="secondary" onClick={handleCancel}>
                        {cancelLabel}
                      </Button>
                      <Button variant="primary" onClick={handleApply}>
                        {applyLabel}
                      </Button>
                    </div>
                  </div>
                </motion.div>
              </RadixDialog.Content>
            </div>
          </RadixDialog.Portal>
        ) : null}
      </AnimatePresence>
    </RadixDialog.Root>
  );
}
