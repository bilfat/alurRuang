'use client';

// Segment entrance transition for public portal routes without remounting navbar/footer.
// PRD Ref: P01–P16; Design Ref: §6.2, §6.3, §15.1

import type { ReactNode } from 'react';
import { PageEnter } from '@/components/motion/content-transition';

export default function PublicTemplate({ children }: { children: ReactNode }) {
  return <PageEnter variant="public">{children}</PageEnter>;
}
