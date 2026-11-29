// PRD Ref: P08; Design Ref: §12.1, §16.2
// Minimal anonymous tracking results page (/lacak/hasil).

import type { Metadata } from 'next';
import { TrackingResultsView } from '@/components/applications/TrackingResultsView';

export const metadata: Metadata = {
  title: 'Hasil Pelacakan',
  description:
    'Ringkasan status pengajuan tanpa menampilkan data pribadi atau dokumen lampiran.',
  robots: { index: false, follow: false },
};

export default function TrackingResultsPage() {
  return (
    <div className="mx-auto max-w-[var(--public-max)] px-4 py-10 md:px-6 md:py-14 min-[1200px]:px-8">
      <TrackingResultsView />
    </div>
  );
}
