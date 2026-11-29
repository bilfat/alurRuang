'use client';

// PRD Ref: L11, M18, M20, M32, M33; Design Ref: §12.4, §14.1
// LOGAS/ASUS conflict detail & deterministic optimizer workspace.

import * as React from 'react';
import { useParams } from 'next/navigation';
import { OptimizerWorkspace } from '@/components/conflicts/OptimizerWorkspace';
import { useAdminSession } from '@/components/shell/AdminSessionContext';
import { Skeleton } from '@/components/ui';

function LogasConflictDetailInner() {
  const params = useParams<{ id: string }>();
  const conflictId = typeof params?.id === 'string' ? params.id : '';
  const { activeBuildingId } = useAdminSession();

  return (
    <OptimizerWorkspace
      roleMode="logas"
      conflictId={conflictId}
      scopeBuildingId={activeBuildingId ?? undefined}
      listPath="/admin/logas/konflik"
      applicationBasePath="/admin/logas/pengajuan"
      calendarPath="/admin/logas/kalender"
    />
  );
}

export default function LogasConflictDetailPage() {
  return (
    <React.Suspense
      fallback={
        <div className="space-y-4" aria-busy="true">
          <Skeleton className="h-9 w-48" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-80 w-full" />
        </div>
      }
    >
      <LogasConflictDetailInner />
    </React.Suspense>
  );
}
