'use client';

// PRD Ref: F10; Design Ref: §8.3, §12.5
// Kemahasiswaan Fakultas conflict groups list wrapping shared ConflictGroupList.

import * as React from 'react';
import { ConflictGroupList } from '@/components/conflicts/ConflictGroupList';
import { useAdminSession } from '@/components/shell/AdminSessionContext';
import { Skeleton } from '@/components/ui';

function FacultyConflictsInner() {
  const { activeFacultyId } = useAdminSession();

  return (
    <ConflictGroupList
      roleMode="faculty"
      scopeFacultyId={activeFacultyId ?? undefined}
      detailBasePath="/admin/fakultas/konflik"
    />
  );
}

export default function FacultyConflictsPage() {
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
      <FacultyConflictsInner />
    </React.Suspense>
  );
}
