import type { Metadata } from 'next';
import { Inter, Plus_Jakarta_Sans } from 'next/font/google';
import type { ReactNode } from 'react';
import { MotionProvider } from '@/components/motion/content-transition';
import { ClientBootstrap } from '@/components/overlays/ClientBootstrap';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
  variable: '--font-inter',
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['500', '600', '700', '800'],
  display: 'swap',
  variable: '--font-jakarta',
});

export const metadata: Metadata = {
  title: {
    default: 'AlurRuang — Portal Peminjaman Fasilitas Kampus',
    template: '%s | AlurRuang',
  },
  description:
    'Portal terpadu untuk melihat ketersediaan ruangan, mengajukan surat peminjaman, melacak proses, dan mengelola jadwal fasilitas kampus.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id" className={`${inter.variable} ${jakarta.variable}`}>
      <body>
        <a href="#main-content" className="skip-link">
          Lewati ke konten utama
        </a>
        <MotionProvider>
          <ClientBootstrap>{children}</ClientBootstrap>
        </MotionProvider>
      </body>
    </html>
  );
}
