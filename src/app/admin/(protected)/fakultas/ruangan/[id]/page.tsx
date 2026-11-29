'use client';

// PRD Ref: F08, M17, M23, M28, M31; Design Ref: §8.1, §12.5
// Dedicated full-page detail & edit route for a faculty room.

import * as React from 'react';
import { useParams } from 'next/navigation';
import { RoomFormView } from '@/components/facilities/RoomFormView';
import { useAdminSession } from '@/components/shell/AdminSessionContext';
import { Breadcrumb } from '@/components/ui';

export default function FacultyRoomDetailPage() {
  const params = useParams<{ id: string }>();
  const roomId = typeof params?.id === 'string' ? params.id : '';
  const { activeFacultyId, setIsDirty } = useAdminSession();

  return (
    <div className="min-w-0 space-y-5">
      <Breadcrumb
        items={[
          { label: 'Overview', href: '/admin/fakultas' },
          { label: 'Ruangan Fakultas', href: '/admin/fakultas/ruangan' },
          { label: 'Detail Ruangan' },
        ]}
      />
      <RoomFormView
        roleMode="faculty"
        roomId={roomId}
        activeFacultyId={activeFacultyId ?? undefined}
        basePath="/admin/fakultas"
        onDirtyChange={setIsDirty}
      />
    </div>
  );
}
