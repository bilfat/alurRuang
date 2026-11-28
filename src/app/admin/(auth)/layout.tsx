// Isolated auth route group layout (separate from protected admin shell to prevent redirect loops).
// PRD Ref: A01, A02; Design Ref: §12.2, §15.1, §15.2

import type { ReactNode } from 'react';

export default function AdminAuthLayout({ children }: { children: ReactNode }) {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="min-h-[100dvh] bg-[var(--canvas)] focus:outline-none"
    >
      {children}
    </main>
  );
}
