'use client';

// PRD Ref: L08, M17, M23, M28, M31; Design Ref: §8.1, §12.4
// Dedicated full-page detail & edit route for a LOGAS public room.

import * as React from 'react';
import { useParams } from 'next/navigation';
import { RoomFormView } from '@/components/facilities/RoomFormView';
import { useAdminSession } from '@/components/shell/AdminSessionContext';
import { Breadcrumb } from '@/components/ui';

export default function LogasRoomDetailPage() {
  const params = useParams<{ id: string }>();
  const roomId = typeof params?.id === 'string' ? params.id : '';
  const { setIsDirty } = useAdminSession();

  return (
    <div className="min-w-0 space-y-5">
      <Breadcrumb
        items={[
          { label: 'Overview', href: '/admin/logas' },
          { label: 'Ruangan', href: '/admin/logas/ruangan' },
          { label: 'Detail Ruangan' },
        ]}
      />
      <RoomFormView
        roleMode="logas"
        roomId={roomId}
        basePath="/admin/logas"
        onDirtyChange={setIsDirty}
      />
    </div>
  );
}
