// PRD Ref: P07; Design Ref: §12.1, §16.2
// Anonymous tracking search page (/lacak).

import type { Metadata } from 'next';
import { TrackingLookup } from '@/components/applications/TrackingLookup';

export const metadata: Metadata = {
  title: 'Lacak Pengajuan',
  description:
    'Cari status ringkas pengajuan peminjaman ruangan menggunakan nama pemohon dan nama kegiatan atau kode akses privat.',
};

export default function TrackingSearchPage() {
  return (
    <div className="mx-auto max-w-[var(--public-max)] px-4 py-10 md:px-6 md:py-14 min-[1200px]:px-8">
      <TrackingLookup />
    </div>
  );
}
