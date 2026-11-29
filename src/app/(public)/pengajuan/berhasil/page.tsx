// PRD Ref: P06; Design Ref: §12.1, §16.2
// One-time submission receipt page (/pengajuan/berhasil).

import type { Metadata } from 'next';
import { ReceiptSuccessView } from '@/components/applications/ReceiptSuccessView';

export const metadata: Metadata = {
  title: 'Pengajuan Diterima',
  description:
    'Bukti penerimaan pengajuan beserta nomor referensi dan kode akses privat satu kali.',
  robots: { index: false, follow: false },
};

export default function ApplicationReceiptPage() {
  return (
    <div className="mx-auto max-w-[var(--public-max)] px-4 py-10 md:px-6 md:py-14 min-[1200px]:px-8">
      <ReceiptSuccessView />
    </div>
  );
}
