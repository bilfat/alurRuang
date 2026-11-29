// PRD Ref: P13; Design Ref: §12.1, §14.2, §16.2
// Private applicant material recovery comparison route (/pengajuan/[id]/pemulihan).

import type { Metadata } from 'next';
import { PrivateApplicationRouteShell } from '@/components/applications/PrivateApplicationRouteShell';

export const metadata: Metadata = {
  title: 'Pemulihan Pengajuan',
  description:
    'Bandingkan jadwal dan ruangan baru dengan pengajuan semula serta tinjau dampaknya sebelum menerapkan perubahan.',
  robots: { index: false, follow: false },
};

export default async function ApplicationRecoveryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PrivateApplicationRouteShell applicationId={id} view="pemulihan" />;
}
