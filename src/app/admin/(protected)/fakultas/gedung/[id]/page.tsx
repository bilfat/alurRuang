'use client';

// PRD Ref: F06, M17, M23, M31; Design Ref: §8.1, §12.5
// Dedicated full-page detail & edit route for a faculty building.

import * as React from 'react';
import { useParams } from 'next/navigation';
import { BuildingFormView } from '@/components/facilities/BuildingFormView';
import { useAdminSession } from '@/components/shell/AdminSessionContext';
import { Breadcrumb } from '@/components/ui';

export default function FacultyBuildingDetailPage() {
  const params = useParams<{ id: string }>();
  const buildingId = typeof params?.id === 'string' ? params.id : '';
  const { activeFacultyId, setIsDirty } = useAdminSession();

  return (
    <div className="min-w-0 space-y-5">
      <Breadcrumb
        items={[
          { label: 'Overview', href: '/admin/fakultas' },
          { label: 'Gedung Fakultas', href: '/admin/fakultas/gedung' },
          { label: 'Detail Gedung' },
        ]}
      />
      <BuildingFormView
        roleMode="faculty"
        buildingId={buildingId}
        activeFacultyId={activeFacultyId ?? undefined}
        basePath="/admin/fakultas"
        onDirtyChange={setIsDirty}
      />
    </div>
  );
}
