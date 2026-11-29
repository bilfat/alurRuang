'use client';

// PRD Ref: L07; Design Ref: §8.3, §12.4
// LOGAS/ASUS public rooms management page wrapping shared RoomListWorkspace.

import * as React from 'react';
import { RoomListWorkspace } from '@/components/facilities/RoomListWorkspace';
import { useAdminSession } from '@/components/shell/AdminSessionContext';

export default function LogasRoomsPage() {
  const { activeBuildingId } = useAdminSession();

  return (
    <RoomListWorkspace
      roleMode="logas"
      scopeBuildingId={activeBuildingId ?? undefined}
      basePath="/admin/logas"
    />
  );
}
