// Programmatic QA & DevTools hooks — NEVER exposed as visible UI controls.
// Design Ref: §3.1 #9, §5.2 #4

import { ApiClientError } from '@/lib/api/client';
import { clearAllBlobs } from './blob-store';
import { resetDbToSeed } from './db';

export type QaFaultType =
  | 'submit_timeout'
  | 'optimizer_unknown'
  | 'optimizer_failed'
  | 'service_unavailable';

export interface AlurRuangQaHandle {
  resetSeed: () => Promise<void>;
  setFault: (fault: QaFaultType) => void;
  clearFaults: () => void;
  setEmptyCatalog: (enabled: boolean) => void;
}

declare global {
  interface Window {
    __alurRuangQA?: AlurRuangQaHandle;
  }
}

const activeFaults = new Set<QaFaultType>();
let emptyCatalogForced = false;

export function hasQaFault(fault: QaFaultType): boolean {
  return activeFaults.has(fault);
}

export function isEmptyCatalogForced(): boolean {
  return emptyCatalogForced;
}

export function setQaFault(fault: QaFaultType): void {
  activeFaults.add(fault);
}

export function clearQaFaults(): void {
  activeFaults.clear();
}

export function setEmptyCatalogState(enabled: boolean): void {
  emptyCatalogForced = enabled;
}

export function assertServiceAvailable(): void {
  if (hasQaFault('service_unavailable')) {
    throw new ApiClientError({
      status: 500,
      code: 'SERVICE_UNAVAILABLE',
      message:
        'Layanan ketersediaan sedang mengalami gangguan sementara. Silakan muat ulang beberapa saat lagi.',
    });
  }
}

export function registerQaHooks(): AlurRuangQaHandle {
  const handle: AlurRuangQaHandle = {
    async resetSeed() {
      activeFaults.clear();
      emptyCatalogForced = false;
      await clearAllBlobs();
      resetDbToSeed();
    },
    setFault(fault: QaFaultType) {
      setQaFault(fault);
    },
    clearFaults() {
      clearQaFaults();
    },
    setEmptyCatalog(enabled: boolean) {
      setEmptyCatalogState(enabled);
    },
  };

  if (typeof window !== 'undefined') {
    window.__alurRuangQA = handle;
  }

  return handle;
}
