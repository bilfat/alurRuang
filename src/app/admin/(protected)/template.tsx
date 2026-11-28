'use client';

// Segment entrance transition for protected admin pages (subtle 160ms fade without remounting shell).
// PRD Ref: A03, D01–D06, L01–L12, F01–F12, S01–S07; Design Ref: §6.2, §6.3, §15.1

import type { ReactNode } from 'react';
import { PageEnter } from '@/components/motion/content-transition';

export default function AdminProtectedTemplate({
  children,
}: {
  children: ReactNode;
}) {
  return <PageEnter variant="admin">{children}</PageEnter>;
}
