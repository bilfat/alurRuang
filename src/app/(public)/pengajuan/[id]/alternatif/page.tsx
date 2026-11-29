// PRD Ref: P12; Design Ref: §9, §12.1, §16.2
// Private applicant alternatives & offers list route (/pengajuan/[id]/alternatif).

import type { Metadata } from 'next';
import { PrivateApplicationRouteShell } from '@/components/applications/PrivateApplicationRouteShell';

export const metadata: Metadata = {
  title: 'Alternatif Ruangan & Jadwal',
  description:
    'Tinjau penawaran alternatif dari pengelola atau cari jadwal pengganti untuk pengajuan Anda.',
  robots: { index: false, follow: false },
};

export default async function ApplicationAlternativesPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PrivateApplicationRouteShell applicationId={id} view="alternatif" />;
}
