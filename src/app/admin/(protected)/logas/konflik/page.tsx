'use client';

// PRD Ref: L10; Design Ref: §8.3, §12.4
// LOGAS/ASUS conflict groups list wrapping shared ConflictGroupList.

import * as React from 'react';
import { ConflictGroupList } from '@/components/conflicts/ConflictGroupList';
import { useAdminSession } from '@/components/shell/AdminSessionContext';
import { Skeleton } from '@/components/ui';

function LogasConflictsInner() {
  const { activeBuildingId } = useAdminSession();

  return (
    <ConflictGroupList
      roleMode="logas"
      scopeBuildingId={activeBuildingId ?? undefined}
      detailBasePath="/admin/logas/konflik"
    />
  );
}

export default function LogasConflictsPage() {
  return (
    <React.Suspense
      fallback={
        <div className="space-y-4" aria-busy="true">
          <Skeleton className="h-10 w-56" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-72 w-full" />
        </div>
      }
    >
      <LogasConflictsInner />
    </React.Suspense>
  );
}
