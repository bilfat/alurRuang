// Public portal shell layout: sticky glassmorphic navbar, focusable main content, solid footer.
// PRD Ref: P01–P16; Design Ref: §7.1, §15.1, §15.2

import type { ReactNode } from 'react';
import { PublicFooter } from '@/components/shell/PublicFooter';
import { PublicNavbar } from '@/components/shell/PublicNavbar';

export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-[100dvh] flex-col bg-[var(--canvas)]">
      <PublicNavbar />
      <main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none">
        {children}
      </main>
      <PublicFooter />
    </div>
  );
}
