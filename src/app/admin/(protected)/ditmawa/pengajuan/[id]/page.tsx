'use client';

// PRD Ref: D03; Design Ref: §12.3
// Ditmawa application review & letter decision workspace wrapping shared AdminApplicationDetail.

import * as React from 'react';
import { useParams } from 'next/navigation';
import { AdminApplicationDetail } from '@/components/applications/AdminApplicationDetail';
import { Skeleton } from '@/components/ui';

export default function DitmawaApplicationDetailPage() {
  const params = useParams<{ id: string }>();
  const applicationId = typeof params?.id === 'string' ? params.id : '';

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
        roleMode="ditmawa"
        applicationId={applicationId}
        listPath="/admin/ditmawa/pengajuan"
        calendarPath="/admin/ditmawa/kalender"
      />
    </React.Suspense>
  );
}
