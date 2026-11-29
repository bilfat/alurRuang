'use client';

// PRD Ref: D04, M16; Design Ref: §8.4, §12.3
// Strictly read-only public facility calendar for Ditmawa: zero block/external creation,
// zero edit/delete controls; selecting any event opens M16 in read-only ditmawa mode.

import * as React from 'react';
import {
  CalendarWorkspace,
  type CalendarEventSelection,
} from '@/components/calendar/CalendarWorkspace';
import { useOverlay } from '@/components/overlays/OverlayContext';
import { Skeleton, ToneBadge } from '@/components/ui';

function DitmawaCalendarInner() {
  const { openOverlay } = useOverlay();

  const handleEventSelect = React.useCallback(
    (selection: CalendarEventSelection) => {
      if (selection.kind === 'entry' && selection.entry) {
        openOverlay('calendar-event-detail', {
          roleMode: 'ditmawa',
          kind: selection.entry.source_type,
          entry: selection.entry,
          roomName: selection.entry.room_name,
          applicationHref: selection.entry.application_id
            ? `/admin/ditmawa/pengajuan/${selection.entry.application_id}`
            : undefined,
        });
        return;
      }

      if (selection.kind === 'pending' && selection.pendingItem) {
        openOverlay('calendar-event-detail', {
          roleMode: 'ditmawa',
          kind: 'PENDING',
          pendingItem: selection.pendingItem,
          roomName: selection.pendingItem.room_name,
          applicationHref: selection.pendingItem.application_id
            ? `/admin/ditmawa/pengajuan/${selection.pendingItem.application_id}`
            : undefined,
        });
      }
    },
    [openOverlay],
  );

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h1 className="heading-2 text-[var(--text-primary)]">
            Kalender Umum
          </h1>
          <p className="max-w-[72ch] text-[14px] leading-[22px] text-[var(--text-secondary)]">
            Pantau jadwal booking terkonfirmasi, blokir ruangan, jadwal
            eksternal, serta pengajuan menunggu pada fasilitas umum (WIB).
          </p>
        </div>
        <ToneBadge tone="neutral" icon="Info" label="Mode hanya baca" />
      </div>

      <CalendarWorkspace
        mode="ditmawa"
        syncUrl
        onEventSelect={handleEventSelect}
      />
    </div>
  );
}

export default function DitmawaCalendarPage() {
  return (
    <React.Suspense
      fallback={
        <div className="space-y-4" aria-busy="true">
          <Skeleton className="h-10 w-56" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-80 w-full" />
        </div>
      }
    >
      <DitmawaCalendarInner />
    </React.Suspense>
  );
}
