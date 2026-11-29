'use client';

// PRD Ref: F02; Design Ref: §8.3, §12.5
// Kemahasiswaan Fakultas application inbox strictly scoped by activeFacultyId.

import * as React from 'react';
import { AdminInboxTable } from '@/components/applications/AdminInboxTable';
import { useAdminSession } from '@/components/shell/AdminSessionContext';
import { Skeleton } from '@/components/ui';

function FacultyApplicationsInner() {
  const { activeFacultyId } = useAdminSession();

  return (
    <AdminInboxTable
      roleMode="faculty"
      scopeFacultyId={activeFacultyId ?? undefined}
      detailBasePath="/admin/fakultas/pengajuan"
    />
  );
}

export default function FacultyApplicationsPage() {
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
      <FacultyApplicationsInner />
    </React.Suspense>
  );
}
