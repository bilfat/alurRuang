'use client';

// PRD Ref: F09, M23, M31; Design Ref: §8.1, §12.5
// Dedicated full-page Room Rules & Opening Hours editor for faculty rooms.
// Hides stage-2 building documents and requires_ditmawa_proof_on_acc via roleMode="faculty".

import * as React from 'react';
import { useParams } from 'next/navigation';
import { RoomRulesEditor } from '@/components/facilities/RoomRulesEditor';
import { useAdminSession } from '@/components/shell/AdminSessionContext';
import { Breadcrumb } from '@/components/ui';

export default function FacultyRoomRulesPage() {
  const params = useParams<{ id: string }>();
  const roomId = typeof params?.id === 'string' ? params.id : '';
  const { activeFacultyId, setIsDirty } = useAdminSession();

  return (
    <div className="min-w-0 space-y-5">
      <Breadcrumb
        items={[
          { label: 'Overview', href: '/admin/fakultas' },
          { label: 'Ruangan Fakultas', href: '/admin/fakultas/ruangan' },
          {
            label: 'Detail Ruangan',
            href: `/admin/fakultas/ruangan/${roomId}`,
          },
          { label: 'Aturan & Jam Operasional' },
        ]}
      />
      <RoomRulesEditor
        roleMode="faculty"
        roomId={roomId}
        activeFacultyId={activeFacultyId ?? undefined}
        basePath="/admin/fakultas"
        onDirtyChange={setIsDirty}
      />
    </div>
  );
}
