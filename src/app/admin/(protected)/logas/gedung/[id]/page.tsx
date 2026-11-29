'use client';

// PRD Ref: L06, M17, M23, M31; Design Ref: §8.1, §12.4
// Dedicated full-page detail & edit route for a LOGAS public building.

import * as React from 'react';
import { useParams } from 'next/navigation';
import { BuildingFormView } from '@/components/facilities/BuildingFormView';
import { useAdminSession } from '@/components/shell/AdminSessionContext';
import { Breadcrumb } from '@/components/ui';

export default function LogasBuildingDetailPage() {
  const params = useParams<{ id: string }>();
  const buildingId = typeof params?.id === 'string' ? params.id : '';
  const { setIsDirty } = useAdminSession();

  return (
    <div className="min-w-0 space-y-5">
      <Breadcrumb
        items={[
          { label: 'Overview', href: '/admin/logas' },
          { label: 'Gedung', href: '/admin/logas/gedung' },
          { label: 'Detail Gedung' },
        ]}
      />
      <BuildingFormView
        roleMode="logas"
        buildingId={buildingId}
        basePath="/admin/logas"
        onDirtyChange={setIsDirty}
      />
    </div>
  );
}
