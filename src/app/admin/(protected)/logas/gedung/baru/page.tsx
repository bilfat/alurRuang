'use client';

// PRD Ref: L06, M23; Design Ref: §8.1, §12.4
// Dedicated full-page route for creating a public building (LOGAS Koordinator only).

import * as React from 'react';
import { BuildingFormView } from '@/components/facilities/BuildingFormView';
import { useAdminSession } from '@/components/shell/AdminSessionContext';
import { Breadcrumb } from '@/components/ui';

export default function LogasBuildingCreatePage() {
  const { setIsDirty } = useAdminSession();

  return (
    <div className="min-w-0 space-y-5">
      <Breadcrumb
        items={[
          { label: 'Overview', href: '/admin/logas' },
          { label: 'Gedung', href: '/admin/logas/gedung' },
          { label: 'Tambah Gedung' },
        ]}
      />
      <BuildingFormView
        roleMode="logas"
        basePath="/admin/logas"
        onDirtyChange={setIsDirty}
      />
    </div>
  );
}
