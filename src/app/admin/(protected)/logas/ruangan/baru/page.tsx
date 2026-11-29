'use client';

// PRD Ref: L08, M23; Design Ref: §8.1, §12.4
// Dedicated full-page route for creating a room under a LOGAS-assigned public building.

import * as React from 'react';
import { useSearchParams } from 'next/navigation';
import { RoomFormView } from '@/components/facilities/RoomFormView';
import { useAdminSession } from '@/components/shell/AdminSessionContext';
import { Breadcrumb, Skeleton } from '@/components/ui';

function LogasRoomCreateInner() {
  const searchParams = useSearchParams();
  const { activeBuildingId, setIsDirty } = useAdminSession();
  const initialBuildingId =
    searchParams.get('building') ?? activeBuildingId ?? undefined;

  return (
    <div className="min-w-0 space-y-5">
      <Breadcrumb
        items={[
          { label: 'Overview', href: '/admin/logas' },
          { label: 'Ruangan', href: '/admin/logas/ruangan' },
          { label: 'Tambah Ruangan' },
        ]}
      />
      <RoomFormView
        roleMode="logas"
        initialBuildingId={initialBuildingId}
        basePath="/admin/logas"
        onDirtyChange={setIsDirty}
      />
    </div>
  );
}

export default function LogasRoomCreatePage() {
  return (
    <React.Suspense
      fallback={
        <div className="space-y-4" aria-busy="true">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-64 w-full" />
        </div>
      }
    >
      <LogasRoomCreateInner />
    </React.Suspense>
  );
}
