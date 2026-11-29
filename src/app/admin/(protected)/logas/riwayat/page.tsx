'use client';

// PRD Ref: L12; Design Ref: §8.3, §12.4
// LOGAS/ASUS booking and operational decision history wrapping shared HistoryTableWorkspace.

import * as React from 'react';
import { HistoryTableWorkspace } from '@/components/applications/HistoryTableWorkspace';
import { useAdminSession } from '@/components/shell/AdminSessionContext';

export default function LogasHistoryPage() {
  const { activeBuildingId } = useAdminSession();

  return (
    <HistoryTableWorkspace
      roleMode="logas"
      scopeBuildingId={activeBuildingId ?? undefined}
      detailBasePath="/admin/logas/pengajuan"
      title="Riwayat Peminjaman & Operasional"
      description="Arsip keputusan booking tahap gedung, jadwal eksternal, blokir ruangan, serta riwayat lintas unit yang teredaksi."
    />
  );
}
