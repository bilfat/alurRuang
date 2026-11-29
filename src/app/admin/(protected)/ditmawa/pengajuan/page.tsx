'use client';

// PRD Ref: D02; Design Ref: §8.3, §12.3
// Ditmawa application inbox wrapping shared AdminInboxTable in ditmawa role mode.

import * as React from 'react';
import { AdminInboxTable } from '@/components/applications/AdminInboxTable';
import { Skeleton } from '@/components/ui';

export default function DitmawaApplicationsPage() {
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
      <AdminInboxTable
        roleMode="ditmawa"
        detailBasePath="/admin/ditmawa/pengajuan"
      />
    </React.Suspense>
  );
}
