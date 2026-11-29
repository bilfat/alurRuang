'use client';

// PRD Ref: F11, M18, M20, M32, M33; Design Ref: §12.5, §14.1
// Kemahasiswaan Fakultas conflict detail & deterministic optimizer workspace.

import * as React from 'react';
import { useParams } from 'next/navigation';
import { OptimizerWorkspace } from '@/components/conflicts/OptimizerWorkspace';
import { useAdminSession } from '@/components/shell/AdminSessionContext';
import { Skeleton } from '@/components/ui';

function FacultyConflictDetailInner() {
  const params = useParams<{ id: string }>();
  const conflictId = typeof params?.id === 'string' ? params.id : '';
  const { activeFacultyId } = useAdminSession();

  return (
    <OptimizerWorkspace
      roleMode="faculty"
      conflictId={conflictId}
      scopeFacultyId={activeFacultyId ?? undefined}
      listPath="/admin/fakultas/konflik"
      applicationBasePath="/admin/fakultas/pengajuan"
      calendarPath="/admin/fakultas/kalender"
    />
  );
}

export default function FacultyConflictDetailPage() {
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
      <FacultyConflictDetailInner />
    </React.Suspense>
  );
}
