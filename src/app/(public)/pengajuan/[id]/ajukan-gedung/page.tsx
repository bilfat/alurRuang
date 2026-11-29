// PRD Ref: P11; Design Ref: §9.1, §12.1, §16.2
// Stage-2 submission to building manager route (/pengajuan/[id]/ajukan-gedung).

import type { Metadata } from 'next';
import { PrivateApplicationRouteShell } from '@/components/applications/PrivateApplicationRouteShell';

export const metadata: Metadata = {
  title: 'Ajukan ke Pengelola Gedung',
  description:
    'Teruskan pengajuan fasilitas umum yang telah disetujui suratnya ke pengelola gedung.',
  robots: { index: false, follow: false },
};

export default async function SubmitToBuildingPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <PrivateApplicationRouteShell applicationId={id} view="ajukan-gedung" />
  );
}
