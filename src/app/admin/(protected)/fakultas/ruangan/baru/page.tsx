'use client';

// PRD Ref: F08, M23; Design Ref: §8.1, §12.5
// Dedicated full-page route for creating a room under a faculty building.

import * as React from 'react';
import { useSearchParams } from 'next/navigation';
import { RoomFormView } from '@/components/facilities/RoomFormView';
import { useAdminSession } from '@/components/shell/AdminSessionContext';
import { Breadcrumb, Skeleton } from '@/components/ui';

function FacultyRoomCreateInner() {
  const searchParams = useSearchParams();
  const { activeFacultyId, setIsDirty } = useAdminSession();
  const initialBuildingId = searchParams.get('building') ?? undefined;

  return (
    <div className="min-w-0 space-y-5">
      <Breadcrumb
        items={[
          { label: 'Overview', href: '/admin/fakultas' },
          { label: 'Ruangan Fakultas', href: '/admin/fakultas/ruangan' },
          { label: 'Tambah Ruangan' },
        ]}
      />
      <RoomFormView
        roleMode="faculty"
        initialBuildingId={initialBuildingId}
        activeFacultyId={activeFacultyId ?? undefined}
        basePath="/admin/fakultas"
        onDirtyChange={setIsDirty}
      />
    </div>
  );
}

export default function FacultyRoomCreatePage() {
  return (
    <React.Suspense
      fallback={
        <div className="space-y-4" aria-busy="true">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-64 w-full" />
        </div>
      }
    >
      <FacultyRoomCreateInner />
    </React.Suspense>
  );
}
