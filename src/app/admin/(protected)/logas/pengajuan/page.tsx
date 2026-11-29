'use client';

// PRD Ref: L02; Design Ref: §8.3, §12.4
// LOGAS/ASUS stage-2 application inbox scoped by activeBuildingId.
// Strictly shows only stage-2 submitted applications (booking_status !== 'NOT_SUBMITTED').

import * as React from 'react';
import { AdminInboxTable } from '@/components/applications/AdminInboxTable';
import { useAdminSession } from '@/components/shell/AdminSessionContext';
import { Skeleton } from '@/components/ui';

function LogasApplicationsInner() {
  const { activeBuildingId } = useAdminSession();

  return (
    <AdminInboxTable
      roleMode="logas"
      scopeBuildingId={activeBuildingId ?? undefined}
      detailBasePath="/admin/logas/pengajuan"
    />
  );
}

export default function LogasApplicationsPage() {
  return (
    <React.Suspense
      fallback={
        <div className="space-y-4" aria-busy="true">
          <Skeleton className="h-10 w-64" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-72 w-full" />
        </div>
      }
    >
      <LogasApplicationsInner />
    </React.Suspense>
  );
}
