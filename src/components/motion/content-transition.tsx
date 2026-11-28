'use client';

// Motion primitives using Motion for React with full reduced-motion accessibility.
// Design Ref: §6.1, §6.2, §6.3, §15.5

import {
  AnimatePresence,
  motion,
  MotionConfig,
  useReducedMotion,
} from 'motion/react';
import type { ReactNode } from 'react';

export const MOTION_EASE_ENTER = [0.16, 1, 0.3, 1] as const;
export const MOTION_EASE_STANDARD = [0.2, 0.8, 0.2, 1] as const;
export const MOTION_EASE_EXIT = [0.4, 0, 1, 1] as const;

export function MotionProvider({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

export interface PageEnterProps {
  children: ReactNode;
  variant?: 'public' | 'admin';
  className?: string;
}

/**
 * Segment entrance wrapper used in route `template.tsx` files.
 * Never remounts persistent shells or delays auth/error transitions.
 */
export function PageEnter({
  children,
  variant = 'public',
  className,
}: PageEnterProps) {
  const reduce = useReducedMotion();
  const isAdmin = variant === 'admin';

  if (reduce) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: isAdmin ? 0 : 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: isAdmin ? 0.16 : 0.22,
        ease: MOTION_EASE_ENTER,
      }}
    >
      {children}
    </motion.div>
  );
}

export interface StepTransitionProps {
  step: number | string;
  direction: 1 | -1;
  children: ReactNode;
  className?: string;
}

const stepVariants = {
  enter: (direction: 1 | -1) => ({
    opacity: 0,
    x: direction * 12,
  }),
  center: {
    opacity: 1,
    x: 0,
  },
  exit: (direction: 1 | -1) => ({
    opacity: 0,
    x: direction * -12,
  }),
};

/**
 * Directional local transition for multi-step wizard content.
 * Keep form state in parent component so keyed steps preserve values.
 */
export function StepTransition({
  step,
  direction,
  children,
  className,
}: StepTransitionProps) {
  const reduce = useReducedMotion();

  if (reduce) {
    return <section className={className}>{children}</section>;
  }

  return (
    <AnimatePresence initial={false} mode="wait" custom={direction}>
      <motion.section
        key={step}
        custom={direction}
        variants={stepVariants}
        initial="enter"
        animate="center"
        exit="exit"
        transition={{
          duration: 0.18,
          ease: MOTION_EASE_ENTER,
        }}
        className={className}
      >
        {children}
      </motion.section>
    </AnimatePresence>
  );
}

export interface PanelPresenceProps {
  panelKey: string | number;
  children: ReactNode;
  className?: string;
  mode?: 'wait' | 'popLayout' | 'sync';
}

/**
 * Local crossfade for tab panels, calendar grid switches, and inline result updates.
 */
export function PanelPresence({
  panelKey,
  children,
  className,
  mode = 'wait',
}: PanelPresenceProps) {
  const reduce = useReducedMotion();

  if (reduce) {
    return <div className={className}>{children}</div>;
  }

  return (
    <AnimatePresence initial={false} mode={mode}>
      <motion.div
        key={panelKey}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{
          duration: 0.14,
          ease: MOTION_EASE_STANDARD,
        }}
        className={className}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

export interface AccordionContentProps {
  open: boolean;
  children: ReactNode;
  id?: string;
  className?: string;
}

/**
 * Accessible expand/collapse container; disables height animation when reduced motion is active.
 */
export function AccordionContent({
  open,
  children,
  id,
  className,
}: AccordionContentProps) {
  const reduce = useReducedMotion();

  if (reduce) {
    if (!open) return null;
    return (
      <div id={id} className={className}>
        {children}
      </div>
    );
  }

  return (
    <AnimatePresence initial={false}>
      {open ? (
        <motion.div
          id={id}
          key="accordion-body"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{
            duration: 0.18,
            ease: MOTION_EASE_STANDARD,
          }}
          style={{ overflow: 'hidden' }}
          className={className}
        >
          {children}
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
