'use client';

// PRD Ref: F06, M23; Design Ref: §8.1, §12.5
// Dedicated full-page route for creating a faculty building.

import * as React from 'react';
import { BuildingFormView } from '@/components/facilities/BuildingFormView';
import { useAdminSession } from '@/components/shell/AdminSessionContext';
import { Breadcrumb } from '@/components/ui';

export default function FacultyBuildingCreatePage() {
  const { activeFacultyId, setIsDirty } = useAdminSession();

  return (
    <div className="min-w-0 space-y-5">
      <Breadcrumb
        items={[
          { label: 'Overview', href: '/admin/fakultas' },
          { label: 'Gedung Fakultas', href: '/admin/fakultas/gedung' },
          { label: 'Tambah Gedung' },
        ]}
      />
      <BuildingFormView
        roleMode="faculty"
        activeFacultyId={activeFacultyId ?? undefined}
        basePath="/admin/fakultas"
        onDirtyChange={setIsDirty}
      />
    </div>
  );
}
