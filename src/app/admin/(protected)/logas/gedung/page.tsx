'use client';

// PRD Ref: L05; Design Ref: §8.3, §12.4
// LOGAS/ASUS public buildings management page wrapping shared BuildingListWorkspace.

import * as React from 'react';
import { BuildingListWorkspace } from '@/components/facilities/BuildingListWorkspace';
import { useAdminSession } from '@/components/shell/AdminSessionContext';

export default function LogasBuildingsPage() {
  const { activeBuildingId } = useAdminSession();

  return (
    <BuildingListWorkspace
      roleMode="logas"
      scopeBuildingId={activeBuildingId ?? undefined}
      basePath="/admin/logas"
    />
  );
}
