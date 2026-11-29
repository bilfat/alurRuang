// PRD Ref: P09; Design Ref: §9, §12.1, §16.2
// Private applicant application detail & live tracking route (/pengajuan/[id]).

import type { Metadata } from 'next';
import { PrivateApplicationRouteShell } from '@/components/applications/PrivateApplicationRouteShell';

export const metadata: Metadata = {
  title: 'Detail Pengajuan',
  description:
    'Halaman privat pemohon untuk memantau status surat, status booking, riwayat, dan langkah berikutnya.',
  robots: { index: false, follow: false },
};

export default async function PrivateApplicationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PrivateApplicationRouteShell applicationId={id} view="detail" />;
}
