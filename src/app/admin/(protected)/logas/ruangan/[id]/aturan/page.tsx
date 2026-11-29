'use client';

// PRD Ref: L09, M23, M31; Design Ref: §8.1, §12.4
// Dedicated full-page Room Rules & Opening Hours editor for LOGAS/ASUS public rooms.

import * as React from 'react';
import { useParams } from 'next/navigation';
import { RoomRulesEditor } from '@/components/facilities/RoomRulesEditor';
import { useAdminSession } from '@/components/shell/AdminSessionContext';
import { Breadcrumb } from '@/components/ui';

export default function LogasRoomRulesPage() {
  const params = useParams<{ id: string }>();
  const roomId = typeof params?.id === 'string' ? params.id : '';
  const { setIsDirty } = useAdminSession();

  return (
    <div className="min-w-0 space-y-5">
      <Breadcrumb
        items={[
          { label: 'Overview', href: '/admin/logas' },
          { label: 'Ruangan', href: '/admin/logas/ruangan' },
          { label: 'Detail Ruangan', href: `/admin/logas/ruangan/${roomId}` },
          { label: 'Aturan & Jam Operasional' },
        ]}
      />
      <RoomRulesEditor
        roleMode="logas"
        roomId={roomId}
        basePath="/admin/logas"
        onDirtyChange={setIsDirty}
      />
    </div>
  );
}
