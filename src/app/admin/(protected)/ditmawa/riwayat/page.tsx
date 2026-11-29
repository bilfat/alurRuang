'use client';

// PRD Ref: D06; Design Ref: §8.3, §12.3
// Ditmawa decision history workspace wrapping shared HistoryTableWorkspace.

import * as React from 'react';
import { HistoryTableWorkspace } from '@/components/applications/HistoryTableWorkspace';

export default function DitmawaHistoryPage() {
  return (
    <HistoryTableWorkspace
      roleMode="ditmawa"
      detailBasePath="/admin/ditmawa/pengajuan"
      title="Riwayat Keputusan Ditmawa"
      description="Arsip keputusan pemeriksaan surat fasilitas umum dan catatan historis yang telah diproses."
    />
  );
}
