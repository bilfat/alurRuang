// PRD Ref: P14; Design Ref: §9, §12.1, §16.2
// Private proofs & documents route (/pengajuan/[id]/bukti).

import type { Metadata } from 'next';
import { PrivateApplicationRouteShell } from '@/components/applications/PrivateApplicationRouteShell';

export const metadata: Metadata = {
  title: 'Bukti & Dokumen Privat',
  description:
    'Akses dokumen pengajuan, catatan persetujuan surat, ringkasan booking, dan versi sebelumnya secara terotorisasi.',
  robots: { index: false, follow: false },
};

export default async function ApplicationProofDocumentsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PrivateApplicationRouteShell applicationId={id} view="bukti" />;
}
