'use client';

// PRD Ref: F04, M15, M16, M17, M24, T60; Design Ref: §8.4, §12.5, §13
// Kemahasiswaan Fakultas operational calendar: supports creating/editing/deleting schedule blocks
// (including KULIAH / academic schedule via M15) and external schedules (M24) within assigned faculty.
// NEVER allows editing, dragging, or deleting confirmed REQUEST bookings (T60).

import * as React from 'react';
import { Ban, Globe } from 'lucide-react';
import { api } from '@/lib/api';
import {
  CalendarWorkspace,
  type CalendarEventSelection,
  type CalendarSlotSelection,
} from '@/components/calendar/CalendarWorkspace';
import { useAdminSession } from '@/components/shell/AdminSessionContext';
import { useOverlay } from '@/components/overlays/OverlayContext';
import { useToast } from '@/components/overlays/ToastContext';
import { Button, Skeleton } from '@/components/ui';
import type { CalendarEntry } from '@/types/domain';

function FacultyCalendarInner() {
  const { activeFacultyId, assignedFaculties } = useAdminSession();
  const { openOverlay, replaceOverlay } = useOverlay();
  const { toast } = useToast();

  const activeFaculty = React.useMemo(
    () => assignedFaculties.find((f) => f.id === activeFacultyId) ?? null,
    [assignedFaculties, activeFacultyId],
  );

  const openCreateBlock = React.useCallback(
    (prefill?: {
      roomId?: string;
      date?: string;
      startTime?: string;
      endTime?: string;
    }) => {
      openOverlay('schedule-block', {
        roleMode: 'faculty',
        scopeFacultyId: activeFacultyId ?? undefined,
        prefill,
      });
    },
    [openOverlay, activeFacultyId],
  );

  const openCreateExternal = React.useCallback(
    (prefill?: {
      roomId?: string;
      date?: string;
      startTime?: string;
      endTime?: string;
    }) => {
      openOverlay('external-schedule', {
        roleMode: 'faculty',
        scopeFacultyId: activeFacultyId ?? undefined,
        prefill,
      });
    },
    [openOverlay, activeFacultyId],
  );

  const handleSlotSelect = React.useCallback(
    (slot: CalendarSlotSelection) => {
      openCreateBlock({
        roomId: slot.roomId,
        date: slot.date,
        startTime: slot.startTime,
        endTime: slot.endTime,
      });
    },
    [openCreateBlock],
  );

  const handleDeleteEntry = React.useCallback(
    (entry: CalendarEntry) => {
      const isBlock = entry.source_type === 'BLOCK';
      replaceOverlay('deactivate-confirm', {
        entityLabel: isBlock ? 'Blokir Jadwal' : 'Jadwal Eksternal',
        entityName:
          entry.title_internal ||
          entry.reason_internal ||
          entry.room_name ||
          entry.id,
        actionLabel: isBlock ? 'Hapus Blokir' : 'Hapus Jadwal',
        title: isBlock ? 'Hapus blokir jadwal' : 'Hapus jadwal eksternal',
        description:
          'Slot waktu pada kalender ruangan fakultas akan dilepaskan dan status konflik pengajuan terkait akan dihitung ulang.',
        requireReason: true,
        reasonLabel: 'Alasan penghapusan jadwal',
        onConfirm: async (reason) => {
          await api.admin.deleteCalendarEntry(entry.id, {
            expected_version: entry.version,
            reason,
          });
          toast({
            tone: 'success',
            title: isBlock
              ? 'Blokir jadwal dihapus'
              : 'Jadwal eksternal dihapus',
            message: 'Slot waktu telah dilepaskan pada kalender fakultas.',
          });
        },
      });
    },
    [replaceOverlay, toast],
  );

  const handleEventSelect = React.useCallback(
    (selection: CalendarEventSelection) => {
      if (selection.kind === 'entry' && selection.entry) {
        const entry = selection.entry;

        // T60: Confirmed REQUEST bookings are strictly read-only from calendar (zero edit/delete hooks)
        if (entry.source_type === 'REQUEST') {
          openOverlay('calendar-event-detail', {
            roleMode: 'faculty',
            kind: 'REQUEST',
            entry,
            roomName: entry.room_name,
            applicationHref: entry.application_id
              ? `/admin/fakultas/pengajuan/${entry.application_id}`
              : undefined,
            conflictHref: '/admin/fakultas/konflik',
          });
          return;
        }

        if (entry.source_type === 'BLOCK') {
          openOverlay('calendar-event-detail', {
            roleMode: 'faculty',
            kind: 'BLOCK',
            entry,
            roomName: entry.room_name,
            onEditBlock: (target) => {
              replaceOverlay('schedule-block', {
                roleMode: 'faculty',
                scopeFacultyId: activeFacultyId ?? undefined,
                existingEntry: target,
              });
            },
            onDeleteEntry: handleDeleteEntry,
          });
          return;
        }

        openOverlay('calendar-event-detail', {
          roleMode: 'faculty',
          kind: 'EXTERNAL',
          entry,
          roomName: entry.room_name,
          onEditExternal: (target) => {
            replaceOverlay('external-schedule', {
              roleMode: 'faculty',
              scopeFacultyId: activeFacultyId ?? undefined,
              existingEntry: target,
            });
          },
          onDeleteEntry: handleDeleteEntry,
        });
        return;
      }

      if (selection.kind === 'pending' && selection.pendingItem) {
        const item = selection.pendingItem;
        openOverlay('calendar-event-detail', {
          roleMode: 'faculty',
          kind: 'PENDING',
          pendingItem: item,
          roomName: item.room_name,
          applicationHref:
            !item.anonymous_only && item.application_id
              ? `/admin/fakultas/pengajuan/${item.application_id}`
              : undefined,
          conflictHref: !item.anonymous_only
            ? '/admin/fakultas/konflik'
            : undefined,
        });
      }
    },
    [openOverlay, replaceOverlay, activeFacultyId, handleDeleteEntry],
  );

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <h1 className="heading-2 text-[var(--text-primary)]">
            Kalender Ruangan Fakultas
          </h1>
          <p className="max-w-[72ch] text-[14px] leading-[22px] text-[var(--text-secondary)]">
            Kelola jadwal ruangan (WIB)
            {activeFaculty ? ` di lingkungan ${activeFaculty.name}` : ''}. Klik
            slot kosong untuk menambahkan blokir perkuliahan atau jadwal
            operasional, atau klik agenda untuk meninjau rinciannya.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            leadingIcon={<Ban className="h-4 w-4" />}
            onClick={() => openCreateBlock()}
          >
            Blokir / Jadwal Kuliah
          </Button>
          <Button
            variant="primary"
            leadingIcon={<Globe className="h-4 w-4" />}
            onClick={() => openCreateExternal()}
          >
            Tambah Jadwal Eksternal
          </Button>
        </div>
      </div>

      <CalendarWorkspace
        mode="faculty"
        scopeFacultyId={activeFacultyId ?? undefined}
        syncUrl
        onCreateBlock={openCreateBlock}
        onCreateExternal={openCreateExternal}
        onSlotSelect={handleSlotSelect}
        onEventSelect={handleEventSelect}
      />
    </div>
  );
}

export default function FacultyCalendarPage() {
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
      <FacultyCalendarInner />
    </React.Suspense>
  );
}
