'use client';

// PRD Ref: F12; Design Ref: §8.3, §12.5
// Kemahasiswaan Fakultas booking and operational decision history wrapping shared HistoryTableWorkspace.

import * as React from 'react';
import { HistoryTableWorkspace } from '@/components/applications/HistoryTableWorkspace';
import { useAdminSession } from '@/components/shell/AdminSessionContext';

export default function FacultyHistoryPage() {
  const { activeFacultyId } = useAdminSession();

  return (
    <HistoryTableWorkspace
      roleMode="faculty"
      scopeFacultyId={activeFacultyId ?? undefined}
      detailBasePath="/admin/fakultas/pengajuan"
      title="Riwayat Peminjaman & Operasional Fakultas"
      description="Arsip keputusan persetujuan satu jalur, jadwal perkuliahan/blokir, jadwal eksternal, serta riwayat lintas unit yang teredaksi."
    />
  );
}
