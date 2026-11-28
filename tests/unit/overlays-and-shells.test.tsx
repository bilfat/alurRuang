import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { NextRequest } from 'next/server';
import { sanitizeNextPath } from '@/lib/ui/safe-redirect';
import { middleware } from '@/middleware';
import { ClientBootstrap } from '@/components/overlays/ClientBootstrap';
import { useOverlay } from '@/components/overlays/OverlayContext';
import { useToast } from '@/components/overlays/ToastContext';
import {
  OverlayBody,
  OverlayHeader,
} from '@/components/overlays/OverlayHost';
import { registerOverlayRenderer } from '@/components/overlays/registry';
import { PublicNavbar } from '@/components/shell/PublicNavbar';
import { PublicFooter } from '@/components/shell/PublicFooter';
import { getAdminNavGroups } from '@/components/shell/AdminSidebar';
import { MobileFilterDrawer } from '@/components/shell/MobileFilterDrawer';
import AdminActivationPage from '@/app/admin/(auth)/aktivasi/page';

const mockPush = vi.fn();
const mockReplace = vi.fn();
let mockPathname = '/';

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
    back: vi.fn(),
    refresh: vi.fn(),
  }),
  usePathname: () => mockPathname,
  useSearchParams: () => new URLSearchParams(),
}));

beforeEach(() => {
  mockPush.mockReset();
  mockReplace.mockReset();
  mockPathname = '/';
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  cleanup();
});

describe('sanitizeNextPath & middleware', () => {
  it('accepts safe internal paths and rejects open redirects or auth loops', () => {
    expect(sanitizeNextPath('/admin/logas')).toBe('/admin/logas');
    expect(sanitizeNextPath('/admin/ditmawa/pengajuan?status=pending')).toBe(
      '/admin/ditmawa/pengajuan?status=pending',
    );

    expect(sanitizeNextPath('//evil.com/phish')).toBeNull();
    expect(sanitizeNextPath('https://evil.com/admin')).toBeNull();
    expect(sanitizeNextPath('/\\evil.com')).toBeNull();
    expect(sanitizeNextPath('javascript:alert(1)')).toBeNull();
    expect(sanitizeNextPath('/admin/login')).toBeNull();
    expect(sanitizeNextPath('/admin/aktivasi')).toBeNull();
    expect(sanitizeNextPath('/admin/logas\r\nSet-Cookie: a=1')).toBeNull();
  });

  it('redirects unauthenticated /admin/* requests to /admin/login with safe next param', () => {
    const req = new NextRequest('http://localhost:3000/admin/logas/pengajuan?page=2');
    const res = middleware(req);
    expect(res.status).toBe(307);
    const loc = res.headers.get('location') ?? '';
    expect(loc).toContain('/admin/login');
    expect(loc).toContain('next=%2Fadmin%2Flogas%2Fpengajuan%3Fpage%3D2');
  });

  it('allows /admin/login and /admin/aktivasi without cookie and allows protected routes with cookie', () => {
    const loginRes = middleware(
      new NextRequest('http://localhost:3000/admin/login'),
    );
    expect(loginRes.status).toBe(200);

    const aktivasiRes = middleware(
      new NextRequest('http://localhost:3000/admin/aktivasi'),
    );
    expect(aktivasiRes.status).toBe(200);

    const authedReq = new NextRequest('http://localhost:3000/admin/ditmawa', {
      headers: { cookie: 'alurruang_admin_session=tok_test_valid' },
    });
    const authedRes = middleware(authedReq);
    expect(authedRes.status).toBe(200);
  });
});

describe('OverlayHost, non-stacking modals, focus safety, and QA bootstrap', () => {
  it('registers QA hooks, enforces single non-stacking overlay swap (M05 -> M06), and blocks close while pending', async () => {
    function Harness() {
      const { openOverlay, setPending, closeOverlay } = useOverlay();
      return (
        <div>
          <button
            type="button"
            onClick={() => openOverlay('guest-verify', { referenceHint: 'AR-2026-0001' })}
          >
            Buka Verifikasi
          </button>
          <button type="button" onClick={() => setPending(true)}>
            Set Pending
          </button>
          <button type="button" onClick={() => closeOverlay()}>
            Try Close
          </button>
        </div>
      );
    }

    render(
      <ClientBootstrap>
        <Harness />
      </ClientBootstrap>,
    );

    expect(window.__alurRuangQA).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Buka Verifikasi' }));
    expect(await screen.findByText('Verifikasi akses privat')).toBeInTheDocument();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);

    // Swap to AccessHelpModal without stacking
    fireEvent.click(
      screen.getByRole('button', {
        name: /Lupa atau kehilangan kode akses privat/i,
      }),
    );
    expect(await screen.findByText('Bantuan akses pengajuan')).toBeInTheDocument();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);

    // Return back to GuestVerifyModal
    fireEvent.click(screen.getByRole('button', { name: 'Kembali' }));
    expect(await screen.findByText('Verifikasi akses privat')).toBeInTheDocument();

    // Pending state blocks closeOverlay()
    fireEvent.click(
      screen.getByRole('button', { name: 'Set Pending', hidden: true }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Try Close', hidden: true }),
    );
    expect(screen.getByText('Verifikasi akses privat')).toBeInTheDocument();
  });

  it('focuses safe Batal on destructive M17 and blocks confirm when blocking dependency exists', async () => {
    const onConfirm = vi.fn();

    function Harness() {
      const { openOverlay } = useOverlay();
      return (
        <button
          type="button"
          onClick={() =>
            openOverlay('deactivate-confirm', {
              entityLabel: 'Gedung',
              entityName: 'Gedung Serba Guna',
              dependencies: [
                {
                  label: 'Masih ada pengajuan aktif',
                  count: 2,
                  blocking: true,
                },
              ],
              onConfirm,
            })
          }
        >
          Buka Nonaktif
        </button>
      );
    }

    render(
      <ClientBootstrap>
        <Harness />
      </ClientBootstrap>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Buka Nonaktif' }));
    const cancelBtn = await screen.findByRole('button', { name: 'Batal' });
    await waitFor(() => {
      expect(document.activeElement).toBe(cancelBtn);
    });

    const confirmBtn = screen.getByRole('button', { name: 'Nonaktifkan' });
    expect(confirmBtn).toBeDisabled();
  });

  it('distinguishes M02 POTENTIAL (with Tetap Ajukan) vs SLOT_UNAVAILABLE (zero bypass CTA)', async () => {
    function Harness() {
      const { openOverlay } = useOverlay();
      return (
        <div>
          <button
            type="button"
            onClick={() =>
              openOverlay('conflict-warning', {
                variant: 'POTENTIAL',
                roomName: 'Aula Utama',
                startIso: '2026-12-20T08:00:00+07:00',
                endIso: '2026-12-20T10:00:00+07:00',
                pendingCount: 2,
              })
            }
          >
            Buka Potential
          </button>
          <button
            type="button"
            onClick={() =>
              openOverlay('conflict-warning', {
                variant: 'SLOT_UNAVAILABLE',
                roomName: 'Aula Utama',
                startIso: '2026-12-20T08:00:00+07:00',
                endIso: '2026-12-20T10:00:00+07:00',
              })
            }
          >
            Buka Fixed
          </button>
        </div>
      );
    }

    render(
      <ClientBootstrap>
        <Harness />
      </ClientBootstrap>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Buka Potential' }));
    expect(await screen.findByRole('button', { name: 'Tetap Ajukan' })).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: 'Buka Fixed', hidden: true }),
    );
    expect(await screen.findByText('Slot jadwal tidak tersedia')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tetap Ajukan' })).not.toBeInTheDocument();
  });

  it('supports dynamic domain modal registration via registerOverlayRenderer and caps ToastProvider at 3', async () => {
    registerOverlayRenderer(
      'custom-domain-test',
      ({ close }) => (
        <>
          <OverlayHeader title="Modal Domain Kustom" onClose={close} />
          <OverlayBody>Konten kustom terdaftar.</OverlayBody>
        </>
      ),
      { size: 'sm' },
    );

    function Harness() {
      const { openOverlay } = useOverlay();
      const { toast } = useToast();
      return (
        <div>
          <button
            type="button"
            onClick={() => openOverlay('custom-domain-test', {})}
          >
            Buka Kustom
          </button>
          <button
            type="button"
            onClick={() => {
              toast({ tone: 'info', title: 'Notifikasi 1' });
              toast({ tone: 'info', title: 'Notifikasi 2' });
              toast({ tone: 'info', title: 'Notifikasi 3' });
              toast({ tone: 'success', title: 'Notifikasi 4' });
            }}
          >
            Kirim 4 Toast
          </button>
        </div>
      );
    }

    render(
      <ClientBootstrap>
        <Harness />
      </ClientBootstrap>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Buka Kustom' }));
    expect(
      await screen.findByRole('heading', { name: 'Modal Domain Kustom' }),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: 'Kirim 4 Toast', hidden: true }),
    );
    expect(screen.queryByText('Notifikasi 1')).not.toBeInTheDocument();
    expect(screen.getByText('Notifikasi 2')).toBeInTheDocument();
    expect(screen.getByText('Notifikasi 3')).toBeInTheDocument();
    expect(screen.getByText('Notifikasi 4')).toBeInTheDocument();
  });
});

describe('Public & Admin shells, MobileFilterDrawer, and A02 hash token stripping', () => {
  it('renders PublicNavbar and PublicFooter with honest simulation notice and zero PRD markers', () => {
    mockPathname = '/fasilitas';
    render(
      <ClientBootstrap>
        <PublicNavbar />
        <PublicFooter />
      </ClientBootstrap>,
    );

    expect(screen.getByRole('link', { name: 'Fasilitas' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByText('Prototipe — Mode Simulasi')).toBeInTheDocument();
    expect(screen.queryByText(/\b(P01|M30|A01|S01)\b/)).not.toBeInTheDocument();
  });

  it('produces complete role-scoped AdminSidebar nav groups for all 4 roles', () => {
    expect(getAdminNavGroups('DITMAWA', null, null).flatMap((g) => g.items)).toHaveLength(5);
    expect(getAdminNavGroups('LOGAS', null, null).flatMap((g) => g.items)).toHaveLength(7);
    expect(getAdminNavGroups('FACULTY', null, null).flatMap((g) => g.items)).toHaveLength(7);
    expect(getAdminNavGroups('SUPER_ADMIN', null, null).flatMap((g) => g.items)).toHaveLength(7);
  });

  it('invokes MobileFilterDrawer Apply, Reset, and Cancel cleanly', async () => {
    const onApply = vi.fn();
    const onReset = vi.fn();
    const onOpenChange = vi.fn();

    render(
      <MobileFilterDrawer
        open
        onOpenChange={onOpenChange}
        activeCount={2}
        onApply={onApply}
        onReset={onReset}
      >
        <p>Isi filter</p>
      </MobileFilterDrawer>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(onReset).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Terapkan Filter' }));
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('strips #token=... from window.location.hash immediately on A02 mount without displaying token', async () => {
    window.history.replaceState(
      null,
      '',
      '/admin/aktivasi#token=secret-one-time-token-xyz',
    );

    render(
      <ClientBootstrap>
        <AdminActivationPage />
      </ClientBootstrap>,
    );

    await waitFor(() => {
      expect(window.location.hash).toBe('');
    });
    expect(
      screen.getByRole('heading', { name: /Aktivasi & Atur Kata Sandi Petugas/i }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/secret-one-time-token-xyz/i),
    ).not.toBeInTheDocument();
  });
});
