'use client';

// PRD Ref: F03, M14, M22; Design Ref: §9, §12.5
// Kemahasiswaan Fakultas 1-stage application detail & atomic decision workspace.
// Wires M14 (ApproveFacultyAtomicModal) and M22 (CancellationDecisionModal) to shared AdminApplicationDetail.

import * as React from 'react';
import { useParams } from 'next/navigation';
import { api } from '@/lib/api';
import { extractWibDateAndTime, intervalsOverlap } from '@/lib/ui/date-time';
import { AdminApplicationDetail } from '@/components/applications/AdminApplicationDetail';
import { useOverlay } from '@/components/overlays/OverlayContext';
import { Skeleton } from '@/components/ui';
import type { Application } from '@/types/domain';

export default function FacultyApplicationDetailPage() {
  const params = useParams<{ id: string }>();
  const applicationId = typeof params?.id === 'string' ? params.id : '';
  const { openOverlay } = useOverlay();
  const approvingAtomicRef = React.useRef(false);

  const handleApproveFacultyAtomic = React.useCallback(
    async (application: Application, reload: () => Promise<void>) => {
      if (approvingAtomicRef.current) return;
      approvingAtomicRef.current = true;
      try {
        let competingPendingCount = 0;
        const wibDate = extractWibDateAndTime(application.start_iso)?.date;
        if (wibDate) {
          try {
            const calRes = await api.admin.getCalendar({
              room_id: application.room_id,
              date_from: `${wibDate}T00:00:00+07:00`,
              date_to: `${wibDate}T23:59:59+07:00`,
              include_pending: true,
            });
            competingPendingCount = calRes.pending_items
              .filter(
                (item) =>
                  item.application_id !== application.id &&
                  intervalsOverlap(
                    application.start_iso,
                    application.end_iso,
                    item.start_iso,
                    item.end_iso,
                    0,
                  ),
              )
              .reduce((sum, item) => sum + item.pending_count, 0);
          } catch {
            competingPendingCount =
              application.conflict_state === 'POTENTIAL' ? 1 : 0;
          }
        }

        openOverlay('approve-faculty-atomic', {
          applicationId: application.id,
          reference: application.reference,
          eventName: application.event_name,
          roomName: application.room_name,
          buildingName: application.building_name,
          ownerUnitName: application.owner_unit_name,
          startIso: application.start_iso,
          endIso: application.end_iso,
          version: application.version,
          competingPendingCount,
          onApproved: () => {
            void reload();
          },
          onStaleConflict: reload,
        });
      } finally {
        approvingAtomicRef.current = false;
      }
    },
    [openOverlay],
  );

  const handleDecideCancellation = React.useCallback(
    (application: Application, reload: () => Promise<void>) => {
      const cancelRequestDecision = (application.decisions ?? []).find(
        (d) =>
          d.stage === 'CANCELLATION' && d.result === 'CANCELLATION_REQUESTED',
      );
      openOverlay('cancellation-decision', {
        mode: 'decide_request',
        applicationId: application.id,
        reference: application.reference,
        eventName: application.event_name,
        roomName: application.room_name,
        buildingName: application.building_name,
        startIso: application.start_iso,
        endIso: application.end_iso,
        version: application.version,
        applicantCancelReason:
          cancelRequestDecision?.reason_public ?? application.latest_public_reason,
        onCompleted: () => {
          void reload();
        },
        onStaleConflict: reload,
      });
    },
    [openOverlay],
  );

  const handleCancelOperational = React.useCallback(
    (application: Application, reload: () => Promise<void>) => {
      openOverlay('cancellation-decision', {
        mode: 'operational_cancel',
        applicationId: application.id,
        reference: application.reference,
        eventName: application.event_name,
        roomName: application.room_name,
        buildingName: application.building_name,
        startIso: application.start_iso,
        endIso: application.end_iso,
        version: application.version,
        onCompleted: () => {
          void reload();
        },
        onStaleConflict: reload,
      });
    },
    [openOverlay],
  );

  return (
    <React.Suspense
      fallback={
        <div className="space-y-4" aria-busy="true">
          <Skeleton className="h-9 w-48" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      }
    >
      <AdminApplicationDetail
        roleMode="faculty"
        applicationId={applicationId}
        listPath="/admin/fakultas/pengajuan"
        calendarPath="/admin/fakultas/kalender"
        conflictPath="/admin/fakultas/konflik"
        onApproveFacultyAtomic={(app, reload) => {
          void handleApproveFacultyAtomic(app, reload);
        }}
        onDecideCancellation={handleDecideCancellation}
        onCancelOperational={handleCancelOperational}
      />
    </React.Suspense>
  );
}
