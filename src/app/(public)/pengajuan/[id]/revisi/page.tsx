// PRD Ref: P10; Design Ref: §10, §12.1, §16.2
// Private applicant revision route (/pengajuan/[id]/revisi).

import type { Metadata } from 'next';
import { PrivateApplicationRouteShell } from '@/components/applications/PrivateApplicationRouteShell';

export const metadata: Metadata = {
  title: 'Revisi Pengajuan',
  description:
    'Perbarui data atau dokumen yang diminta pemeriksa pada pengajuan peminjaman ruangan.',
  robots: { index: false, follow: false },
};

export default async function ApplicationRevisionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PrivateApplicationRouteShell applicationId={id} view="revisi" />;
}
