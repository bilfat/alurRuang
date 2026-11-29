'use client';

// Non-stacking single active overlay state provider.
// PRD Ref: M01–M38; Design Ref: §4.3, §13

import * as React from 'react';
import type { CoreOverlayPropsMap, CoreOverlayType } from './registry';

export interface ActiveOverlayState {
  type: string;
  props: Record<string, unknown>;
  key: number;
}

export interface OverlayContextValue {
  activeOverlay: ActiveOverlayState | null;
  pending: boolean;
  openOverlay: {
    <K extends CoreOverlayType>(type: K, props?: CoreOverlayPropsMap[K]): void;
    (type: string, props?: Record<string, unknown>): void;
  };
  replaceOverlay: {
    <K extends CoreOverlayType>(type: K, props?: CoreOverlayPropsMap[K]): void;
    (type: string, props?: Record<string, unknown>): void;
  };
  closeOverlay: (force?: boolean) => void;
  setPending: (next: boolean) => void;
  setCloseGuard: (guard: (() => boolean) | null) => void;
}

const OverlayContext = React.createContext<OverlayContextValue | null>(null);

export function OverlayProvider({ children }: { children: React.ReactNode }) {
  const [activeOverlay, setActiveOverlay] =
    React.useState<ActiveOverlayState | null>(null);
  const [pending, setPendingState] = React.useState(false);
  const pendingRef = React.useRef(false);
  const closeGuardRef = React.useRef<(() => boolean) | null>(null);
  const seqRef = React.useRef(0);

  const setPending = React.useCallback((next: boolean) => {
    pendingRef.current = next;
    setPendingState(next);
  }, []);

  const setCloseGuard = React.useCallback((guard: (() => boolean) | null) => {
    closeGuardRef.current = guard;
  }, []);

  const openOverlay = React.useCallback(
    (type: string, props?: unknown) => {
      seqRef.current += 1;
      pendingRef.current = false;
      closeGuardRef.current = null;
      setPendingState(false);
      setActiveOverlay({
        type,
        props: (props as Record<string, unknown>) ?? {},
        key: seqRef.current,
      });
    },
    [],
  );

  const replaceOverlay = React.useCallback(
    (type: string, props?: unknown) => {
      seqRef.current += 1;
      pendingRef.current = false;
      closeGuardRef.current = null;
      setPendingState(false);
      setActiveOverlay({
        type,
        props: (props as Record<string, unknown>) ?? {},
        key: seqRef.current,
      });
    },
    [],
  );

  const closeOverlay = React.useCallback((force = false) => {
    if (pendingRef.current && !force) {
      return;
    }
    if (!force && closeGuardRef.current && !closeGuardRef.current()) {
      return;
    }
    pendingRef.current = false;
    closeGuardRef.current = null;
    setPendingState(false);
    setActiveOverlay(null);
  }, []);

  const value = React.useMemo<OverlayContextValue>(
    () => ({
      activeOverlay,
      pending,
      openOverlay: openOverlay as OverlayContextValue['openOverlay'],
      replaceOverlay: replaceOverlay as OverlayContextValue['replaceOverlay'],
      closeOverlay,
      setPending,
      setCloseGuard,
    }),
    [
      activeOverlay,
      pending,
      openOverlay,
      replaceOverlay,
      closeOverlay,
      setPending,
      setCloseGuard,
    ],
  );

  return (
    <OverlayContext.Provider value={value}>{children}</OverlayContext.Provider>
  );
}

export function useOverlay(): OverlayContextValue {
  const ctx = React.useContext(OverlayContext);
  if (!ctx) {
    throw new Error('useOverlay harus dipanggil di dalam OverlayProvider.');
  }
  return ctx;
}
