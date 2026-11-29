'use client';

// PRD Ref: F07; Design Ref: §8.3, §12.5
// Kemahasiswaan Fakultas rooms management page wrapping shared RoomListWorkspace.

import * as React from 'react';
import { RoomListWorkspace } from '@/components/facilities/RoomListWorkspace';
import { useAdminSession } from '@/components/shell/AdminSessionContext';

export default function FacultyRoomsPage() {
  const { activeFacultyId } = useAdminSession();

  return (
    <RoomListWorkspace
      roleMode="faculty"
      scopeFacultyId={activeFacultyId ?? undefined}
      basePath="/admin/fakultas"
    />
  );
}
