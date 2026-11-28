'use client';

// Centralized non-stacking Radix Dialog + Motion overlay host and modal layout chrome.
// PRD Ref: M01–M38; Design Ref: §4.3, §5, §6.2, §13

import * as React from 'react';
import * as RadixDialog from '@radix-ui/react-dialog';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { X } from 'lucide-react';
import {
  MOTION_EASE_ENTER,
  MOTION_EASE_EXIT,
} from '@/components/motion/content-transition';
import { useOverlay } from './OverlayContext';
import {
  getOverlayRenderer,
  subscribeOverlayRegistry,
  type OverlayPresentation,
  type OverlaySize,
} from './registry';

const SIZE_CLASSES: Record<OverlaySize, string> = {
  xs: 'max-w-[360px]',
  sm: 'max-w-[440px]',
  md: 'max-w-[560px]',
  lg: 'max-w-[720px]',
  xl: 'max-w-[960px]',
  viewer: 'max-w-[min(1100px,calc(100vw-32px))]',
  drawer: 'max-w-[720px]',
};

export interface OverlayHeaderProps {
  title: string;
  description?: string;
  icon?: React.ReactNode;
  onClose?: () => void;
  closeDisabled?: boolean;
  trailing?: React.ReactNode;
}

export function OverlayHeader({
  title,
  description,
  icon,
  onClose,
  closeDisabled = false,
  trailing,
}: OverlayHeaderProps) {
  return (
    <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-4 py-4 sm:px-6 sm:py-5">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        {icon ? (
          <span
            className="mt-0.5 inline-flex shrink-0 items-center justify-center"
            aria-hidden="true"
          >
            {icon}
          </span>
        ) : null}
        <div className="min-w-0 flex-1">
          <RadixDialog.Title className="heading-3 text-[var(--text-primary)]">
            {title}
          </RadixDialog.Title>
          {description ? (
            <RadixDialog.Description className="mt-1 text-[14px] leading-[22px] text-[var(--text-secondary)]">
              {description}
            </RadixDialog.Description>
          ) : (
            <RadixDialog.Description className="sr-only">
              Panel dialog {title}
            </RadixDialog.Description>
          )}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {trailing}
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            disabled={closeDisabled}
            aria-label="Tutup dialog"
            className="-mt-1 -mr-1.5 inline-flex h-[44px] w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-md)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </div>
  );
}

export interface OverlayBodyProps {
  children: React.ReactNode;
  className?: string;
}

export function OverlayBody({ children, className = '' }: OverlayBodyProps) {
  return (
    <div
      className={[
        'min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {children}
    </div>
  );
}

export interface OverlayFooterProps {
  children: React.ReactNode;
  className?: string;
}

export function OverlayFooter({ children, className = '' }: OverlayFooterProps) {
  return (
    <div
      className={[
        'flex shrink-0 flex-col-reverse gap-2.5 border-t border-[var(--border-subtle)] bg-[var(--surface)] px-4 pt-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))] sm:flex-row sm:items-center sm:justify-end sm:gap-3 sm:px-6 sm:py-4',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {children}
    </div>
  );
}

export function OverlayHost() {
  const { activeOverlay, pending, closeOverlay, replaceOverlay, setPending } =
    useOverlay();
  const reduce = useReducedMotion();
  const [, forceUpdate] = React.useReducer((c: number) => c + 1, 0);
  const contentRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    return subscribeOverlayRegistry(forceUpdate);
  }, []);

  const entry = activeOverlay ? getOverlayRenderer(activeOverlay.type) : undefined;
  const isOpen = Boolean(activeOverlay && entry);
  const activeKey = activeOverlay?.key ?? null;

  // Preserve accessible focus inside dialog content across replaceOverlay swaps
  // without overriding child modals that explicitly autofocus a safe control.
  React.useEffect(() => {
    if (!isOpen || activeKey === null) return;
    const container = contentRef.current;
    if (!container) return;
    if (!container.contains(document.activeElement)) {
      const firstFocusable = container.querySelector<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (firstFocusable) {
        firstFocusable.focus();
      } else {
        container.focus();
      }
    }
  }, [isOpen, activeKey]);

  const size: OverlaySize = entry?.meta.size ?? 'md';
  const mobileSheet = Boolean(entry?.meta.mobileSheet || size === 'viewer');
  const presentation: OverlayPresentation =
    (activeOverlay && entry?.meta.resolvePresentation?.(activeOverlay.props)) ??
    entry?.meta.presentation ??
    (size === 'drawer' ? 'drawer-right' : 'dialog');

  const isDrawer = presentation === 'drawer-left' || presentation === 'drawer-right';

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      closeOverlay(false);
    }
  };

  const handlePreventDismissIfPending = (event: Event) => {
    if (pending) {
      event.preventDefault();
    }
  };

  const drawerInitialX = presentation === 'drawer-left' ? '-100%' : '100%';
  const drawerWidthClass =
    size === 'drawer'
      ? 'w-full max-w-[720px]'
      : presentation === 'drawer-left'
        ? 'w-[min(320px,90vw)]'
        : 'w-[min(360px,100vw)]';

  return (
    <RadixDialog.Root open={isOpen} onOpenChange={handleOpenChange}>
      <AnimatePresence>
        {isOpen && activeOverlay && entry ? (
          <RadixDialog.Portal forceMount>
            <RadixDialog.Overlay asChild>
              <motion.div
                key="overlay-backdrop"
                initial={reduce ? { opacity: 1 } : { opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={reduce ? { opacity: 0 } : { opacity: 0 }}
                transition={{
                  duration: reduce ? 0 : 0.15,
                  ease: MOTION_EASE_ENTER,
                }}
                className={[
                  'modal-backdrop fixed inset-0',
                  isDrawer
                    ? 'z-[var(--z-drawer-backdrop)]'
                    : 'z-[var(--z-dialog-backdrop)]',
                ].join(' ')}
              />
            </RadixDialog.Overlay>

            <div
              className={[
                'pointer-events-none fixed inset-0 flex',
                isDrawer
                  ? presentation === 'drawer-left'
                    ? 'z-[var(--z-drawer)] items-stretch justify-start'
                    : 'z-[var(--z-drawer)] items-stretch justify-end'
                  : 'z-[var(--z-dialog)] items-center justify-center p-4 max-sm:p-0',
              ].join(' ')}
            >
              <RadixDialog.Content
                asChild
                onEscapeKeyDown={handlePreventDismissIfPending}
                onPointerDownOutside={handlePreventDismissIfPending}
                onInteractOutside={handlePreventDismissIfPending}
              >
                <motion.div
                  ref={contentRef}
                  tabIndex={-1}
                  key={activeOverlay.key}
                  initial={
                    reduce
                      ? { opacity: 1 }
                      : isDrawer
                        ? { x: drawerInitialX, opacity: 0.96 }
                        : { opacity: 0, scale: 0.98, y: 8 }
                  }
                  animate={
                    isDrawer ? { x: 0, opacity: 1 } : { opacity: 1, scale: 1, y: 0 }
                  }
                  exit={
                    reduce
                      ? { opacity: 0, transition: { duration: 0 } }
                      : isDrawer
                        ? {
                            x: drawerInitialX,
                            opacity: 0.96,
                            transition: { duration: 0.18, ease: MOTION_EASE_EXIT },
                          }
                        : {
                            opacity: 0,
                            scale: 0.98,
                            y: 6,
                            transition: { duration: 0.15, ease: MOTION_EASE_EXIT },
                          }
                  }
                  transition={{
                    duration: reduce ? 0 : isDrawer ? 0.26 : 0.22,
                    ease: MOTION_EASE_ENTER,
                  }}
                  className={[
                    'pointer-events-auto flex flex-col overflow-hidden bg-[var(--surface)] text-[var(--text-primary)] shadow-[var(--shadow-3)] focus:outline-none',
                    isDrawer
                      ? `h-[100dvh] ${drawerWidthClass} ${
                          presentation === 'drawer-left'
                            ? 'border-r border-[var(--border-subtle)]'
                            : 'border-l border-[var(--border-subtle)]'
                        }`
                      : [
                          'w-[calc(100vw-32px)] sm:w-full',
                          SIZE_CLASSES[size],
                          'max-h-[85dvh] rounded-[var(--radius-xl)] border border-[var(--border-subtle)]',
                          mobileSheet
                            ? 'max-sm:h-[100dvh] max-sm:max-h-[100dvh] max-sm:w-full max-sm:max-w-none max-sm:rounded-none max-sm:border-0'
                            : 'max-sm:my-4',
                        ].join(' '),
                  ].join(' ')}
                >
                  <entry.Component
                    {...activeOverlay.props}
                    close={() => closeOverlay(false)}
                    replace={replaceOverlay}
                    setPending={setPending}
                    pending={pending}
                  />
                </motion.div>
              </RadixDialog.Content>
            </div>
          </RadixDialog.Portal>
        ) : null}
      </AnimatePresence>
    </RadixDialog.Root>
  );
}
