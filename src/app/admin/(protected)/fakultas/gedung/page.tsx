'use client';

// PRD Ref: F05; Design Ref: §8.3, §12.5
// Kemahasiswaan Fakultas buildings management page wrapping shared BuildingListWorkspace.

import * as React from 'react';
import { BuildingListWorkspace } from '@/components/facilities/BuildingListWorkspace';
import { useAdminSession } from '@/components/shell/AdminSessionContext';

export default function FacultyBuildingsPage() {
  const { activeFacultyId } = useAdminSession();

  return (
    <BuildingListWorkspace
      roleMode="faculty"
      scopeFacultyId={activeFacultyId ?? undefined}
      basePath="/admin/fakultas"
    />
  );
}
