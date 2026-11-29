'use client';

// PRD Ref: S04; Design Ref: §8.3, §12.6
// Hak Akses & Assignment Super Admin (wrapped in Suspense for useSearchParams).

import * as React from 'react';
import { AssignmentsManager } from '@/components/super/AssignmentsManager';
import { Skeleton } from '@/components/ui';

export default function SuperAdminAssignmentPage() {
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
      <AssignmentsManager />
    </React.Suspense>
  );
}
