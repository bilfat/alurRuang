import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { ClientBootstrap } from '@/components/overlays/ClientBootstrap';
import { AdminInboxTable } from '@/components/applications/AdminInboxTable';
import { AdminApplicationDetail } from '@/components/applications/AdminApplicationDetail';
import DitmawaCalendarPage from '@/app/admin/(protected)/ditmawa/kalender/page';
import DitmawaFacilityDirectoryPage from '@/app/admin/(protected)/ditmawa/fasilitas/page';
import { api } from '@/lib/api';
import { getDbSnapshot, mutateDb, resetDbToSeed } from '@/lib/engine/db';
import { SEED_CREDENTIALS, SEED_GUEST_CODES } from '@/lib/engine/seed';

if (typeof globalThis.ResizeObserver === 'undefined') {
  class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  globalThis.ResizeObserver =
    ResizeObserverStub as unknown as typeof ResizeObserver;
}

const mockPush = vi.fn();
const mockReplace = vi.fn();
let mockPathname = '/admin/ditmawa/pengajuan';
let mockSearchParams = new URLSearchParams();

const mockRouter = {
  push: mockPush,
  replace: mockReplace,
  back: vi.fn(),
  refresh: vi.fn(),
};

vi.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
  usePathname: () => mockPathname,
  useSearchParams: () => mockSearchParams,
}));

async function loginAsDitmawa() {
  await api.auth.login({
    email: SEED_CREDENTIALS.ditmawa.email,
    password: SEED_CREDENTIALS.ditmawa.password,
  });
}

beforeEach(async () => {
  mockPush.mockReset();
  mockReplace.mockReset();
  mockPathname = '/admin/ditmawa/pengajuan';
  mockSearchParams = new URLSearchParams();
  resetDbToSeed();
  await loginAsDitmawa();
});

afterEach(() => {
  cleanup();
});

describe('D03 Ditmawa ACC via M08 & 409 STALE_VERSION -> M20', () => {
  it('sets Info Blue Surat disetujui, keeps booking NOT_SUBMITTED, and removes ACC action after refresh', async () => {
    render(
      <ClientBootstrap>
        <AdminApplicationDetail
          roleMode="ditmawa"
          applicationId="app-01"
          listPath="/admin/ditmawa/pengajuan"
          calendarPath="/admin/ditmawa/kalender"
        />
      </ClientBootstrap>,
    );

    // Wait for application details to render
    expect(
      await screen.findByRole('heading', {
        name: /Workshop Fotografi Jurnalistik/i,
      }),
    ).toBeInTheDocument();

    // Open M08 ApproveLetterModal
    const accButtons = screen.getAllByRole('button', { name: /^Setujui Surat$/i });
    fireEvent.click(accButtons[0]!);

    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText(
        /Menyetujui surat belum mengonfirmasi peminjaman ruangan\. Pemohon tetap harus mengajukan ke pengelola gedung\./i,
      ),
    ).toBeInTheDocument();

    // Check all 3 administrative checklist checkboxes
    const checkboxes = within(dialog).getAllByRole('checkbox');
    expect(checkboxes.length).toBe(3);
    for (const cb of checkboxes) {
      fireEvent.click(cb);
    }

    // Fill separated public & internal notes
    fireEvent.change(
      within(dialog).getByLabelText(/Catatan Publik \(terlihat pemohon\)/i),
      { target: { value: 'Surat disetujui. Silakan teruskan ke pengelola gedung.' } },
    );
    fireEvent.change(
      within(dialog).getByLabelText(/Catatan Internal \(khusus petugas\)/i),
      { target: { value: 'Verifikasi proposal dan tanda tangan ketua UKM lengkap.' } },
    );

    fireEvent.click(
      within(dialog).getByRole('button', { name: /^Setujui Surat$/i }),
    );

    // Wait for modal to close and status badges to update
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    // Verify strict status separation: Info Blue APPROVED + Neutral NOT_SUBMITTED
    const letterBadge = await screen.findByText(/Surat: Surat disetujui/i);
    expect(letterBadge.closest('.status-badge')).toHaveAttribute(
      'data-tone',
      'info',
    );
    expect(letterBadge.closest('.status-badge')).not.toHaveAttribute(
      'data-tone',
      'success',
    );

    const bookingBadge = screen.getByText(/Booking: Belum diajukan ke gedung/i);
    expect(bookingBadge.closest('.status-badge')).toHaveAttribute(
      'data-tone',
      'neutral',
    );

    // ACC button must disappear from server allowed_actions after reload
    expect(
      screen.queryByRole('button', { name: /^Setujui Surat$/i }),
    ).not.toBeInTheDocument();

    // Verify DB state directly
    const updated = getDbSnapshot().applications.find((a) => a.id === 'app-01')!;
    expect(updated.letter_status).toBe('APPROVED');
    expect(updated.booking_status).toBe('NOT_SUBMITTED');

    // Verify zero PRD markers leaked into visible text
    expect(document.body.textContent).not.toMatch(/\b(D0[1-6]|M0[89]|M10|M16|M38)\b/);
  });

  it('replaces M08 with M20 StaleConflictModal on 409 STALE_VERSION and reloads fresh version', async () => {
    render(
      <ClientBootstrap>
        <AdminApplicationDetail
          roleMode="ditmawa"
          applicationId="app-01"
          listPath="/admin/ditmawa/pengajuan"
          calendarPath="/admin/ditmawa/kalender"
        />
      </ClientBootstrap>,
    );

    expect(await screen.findByText(/Versi v1/i)).toBeInTheDocument();

    // Open M08 while at version 1
    fireEvent.click(
      screen.getAllByRole('button', { name: /^Setujui Surat$/i })[0]!,
    );
    const dialog = await screen.findByRole('dialog');

    // Simulate concurrent modification bumping version to 2 in DB
    await act(async () => {
      mutateDb((draft) => {
        const target = draft.applications.find((a) => a.id === 'app-01');
        if (target) target.version = 2;
      });
    });

    for (const cb of within(dialog).getAllByRole('checkbox')) {
      fireEvent.click(cb);
    }

    fireEvent.click(
      within(dialog).getByRole('button', { name: /^Setujui Surat$/i }),
    );

    // Expect M20 stale conflict modal to replace M08
    expect(
      await screen.findByText(/Versi data tidak lagi mutakhir/i),
    ).toBeInTheDocument();

    // Click Muat Data Terbaru to reload fresh version v2
    fireEvent.click(
      screen.getByRole('button', { name: /Muat Data Terbaru/i }),
    );

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(await screen.findByText(/Versi v2/i)).toBeInTheDocument();
  });
});

describe('D02 -> D03 ?from= filter return preservation & sanitization', () => {
  it('encodes active D02 filters into detail link and preserves them on D03 Back button', async () => {
    mockPathname = '/admin/ditmawa/pengajuan';
    mockSearchParams = new URLSearchParams('tab=approved&unsubmitted=1&q=Paduan');

    render(
      <ClientBootstrap>
        <AdminInboxTable
          roleMode="ditmawa"
          detailBasePath="/admin/ditmawa/pengajuan"
        />
      </ClientBootstrap>,
    );

    const detailLinks = await screen.findAllByRole('link', {
      name: /Buka Detail/i,
    });
    expect(detailLinks.length).toBeGreaterThan(0);

    const href = detailLinks[0]!.getAttribute('href') ?? '';
    expect(href).toContain('/admin/ditmawa/pengajuan/app-03?from=');
    const parsed = new URL(href, 'http://alurruang.local');
    const encodedFrom = parsed.searchParams.get('from');
    expect(encodedFrom).toContain('/admin/ditmawa/pengajuan?');
    expect(encodedFrom).toContain('tab=approved');
    expect(encodedFrom).toContain('unsubmitted=1');
    expect(encodedFrom).toContain('q=Paduan');

    // Now render D03 with that exact ?from= param
    cleanup();
    mockPathname = '/admin/ditmawa/pengajuan/app-03';
    mockSearchParams = new URLSearchParams(
      `from=${encodeURIComponent(encodedFrom!)}`,
    );

    render(
      <ClientBootstrap>
        <AdminApplicationDetail
          roleMode="ditmawa"
          applicationId="app-03"
          listPath="/admin/ditmawa/pengajuan"
          calendarPath="/admin/ditmawa/kalender"
        />
      </ClientBootstrap>,
    );

    const backLink = await screen.findByRole('link', {
      name: /Kembali ke Daftar Pengajuan/i,
    });
    expect(backLink.getAttribute('href')).toBe(encodedFrom);
  });

  it('sanitizes untrusted or cross-role ?from= values back to default listPath', async () => {
    mockPathname = '/admin/ditmawa/pengajuan/app-03';
    mockSearchParams = new URLSearchParams(
      `from=${encodeURIComponent('https://evil.example/phish')}`,
    );

    render(
      <ClientBootstrap>
        <AdminApplicationDetail
          roleMode="ditmawa"
          applicationId="app-03"
          listPath="/admin/ditmawa/pengajuan"
          calendarPath="/admin/ditmawa/kalender"
        />
      </ClientBootstrap>,
    );

    const backLink = await screen.findByRole('link', {
      name: /Kembali ke Daftar Pengajuan/i,
    });
    expect(backLink.getAttribute('href')).toBe('/admin/ditmawa/pengajuan');
  });
});

describe('D04 & D05 strictly read-only enforcement', () => {
  it('D04 Kalender Umum renders zero create/edit/block/delete controls', async () => {
    mockPathname = '/admin/ditmawa/kalender';
    mockSearchParams = new URLSearchParams();

    render(
      <ClientBootstrap>
        <DitmawaCalendarPage />
      </ClientBootstrap>,
    );

    expect(
      await screen.findByRole('heading', { name: /Kalender Umum/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Mode hanya baca/i)).toBeInTheDocument();

    expect(
      screen.queryByRole('button', { name: /Tambah Blokir/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Jadwal Eksternal/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Hapus Blokir|Ubah Blokir/i }),
    ).not.toBeInTheDocument();
  });

  it('D05 Direktori Fasilitas is read-only, previews facility via M28, and links to D04 calendar', async () => {
    mockPathname = '/admin/ditmawa/fasilitas';
    mockSearchParams = new URLSearchParams();

    render(
      <ClientBootstrap>
        <DitmawaFacilityDirectoryPage />
      </ClientBootstrap>,
    );

    expect(
      await screen.findByRole('heading', { name: /Direktori Fasilitas Umum/i }),
    ).toBeInTheDocument();
    const gsgMatches = await screen.findAllByText('Aula Utama GSG');
    expect(gsgMatches.length).toBeGreaterThan(0);

    // Strictly zero CRUD buttons
    expect(
      screen.queryByRole('button', {
        name: /Tambah|Buat|Ubah|Edit|Hapus|Nonaktifkan/i,
      }),
    ).not.toBeInTheDocument();

    // Click Pratinjau -> opens M28 readonly-reference with Lihat Kalender link
    const previewButtons = screen.getAllByRole('button', {
      name: /Pratinjau/i,
    });
    fireEvent.click(previewButtons[0]!);

    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText(/Mode pratinjau hanya baca/i),
    ).toBeInTheDocument();
    const calLink = within(dialog).getByRole('link', {
      name: /Lihat Kalender/i,
    });
    expect(calLink.getAttribute('href')).toContain(
      '/admin/ditmawa/kalender?room=',
    );
  });
});

describe('M38 ReissueGuestAccessModal', () => {
  it('displays newly generated one-time code and revokes old guest token/session', async () => {
    const oldCode = SEED_GUEST_CODES['app-01']!;

    // Verify old code works prior to reissue
    const initialExchange = await api.guest.exchangeAccess({
      access_code: oldCode,
      application_id: 'app-01',
    });
    expect(initialExchange.application_id).toBe('app-01');

    // Re-authenticate as Ditmawa for detail view
    await loginAsDitmawa();

    render(
      <ClientBootstrap>
        <AdminApplicationDetail
          roleMode="ditmawa"
          applicationId="app-01"
          listPath="/admin/ditmawa/pengajuan"
          calendarPath="/admin/ditmawa/kalender"
        />
      </ClientBootstrap>,
    );

    const reissueBtn = await screen.findByRole('button', {
      name: /Terbitkan Ulang Kode Akses/i,
    });
    fireEvent.click(reissueBtn);

    const dialog = await screen.findByRole('dialog');
    fireEvent.change(
      within(dialog).getByLabelText(/Alasan penerbitan ulang akses/i),
      {
        target: {
          value: 'Pemohon kehilangan kode akses dan sudah diverifikasi di loket.',
        },
      },
    );
    fireEvent.click(within(dialog).getByRole('checkbox'));
    fireEvent.click(
      within(dialog).getByRole('button', { name: /^Terbitkan Ulang$/i }),
    );

    const codeEl = await screen.findByTestId('reissued-guest-code');
    const newCode = (codeEl.textContent ?? '').trim();
    expect(newCode.length).toBeGreaterThanOrEqual(16);
    expect(newCode).not.toBe(oldCode);
    expect(
      screen.getByText(/Kode dan sesi tamu sebelumnya telah dicabut/i),
    ).toBeInTheDocument();

    // Old code must now fail; new code must succeed
    await expect(
      api.guest.exchangeAccess({
        access_code: oldCode,
        application_id: 'app-01',
      }),
    ).rejects.toThrow();

    const newExchange = await api.guest.exchangeAccess({
      access_code: newCode,
      application_id: 'app-01',
    });
    expect(newExchange.application_id).toBe('app-01');
  });
});

describe('Fix Round 1 — ACC subfilter tab sync & mobile sticky cancellation bar', () => {
  it('auto-switches D02 tab to ACC when toggling ACC belum submit gedung from Menunggu Review', async () => {
    mockPathname = '/admin/ditmawa/pengajuan';
    mockSearchParams = new URLSearchParams();

    render(
      <ClientBootstrap>
        <AdminInboxTable
          roleMode="ditmawa"
          detailBasePath="/admin/ditmawa/pengajuan"
        />
      </ClientBootstrap>,
    );

    // Wait for initial pending review items (app-01)
    expect((await screen.findAllByText('AR-2026-0101')).length).toBeGreaterThan(
      0,
    );

    // Toggle "ACC belum submit gedung" checkbox while on Menunggu Review tab
    const subfilterCheckbox = screen.getByRole('checkbox', {
      name: /ACC belum submit gedung/i,
    });
    fireEvent.click(subfilterCheckbox);

    // Should auto-switch to ACC tab and display app-03 (AR-2026-0103) instead of empty state
    expect((await screen.findAllByText('AR-2026-0103')).length).toBeGreaterThan(
      0,
    );
    const accTab = screen.getByRole('tab', { name: /^ACC/i });
    expect(accTab).toHaveAttribute('data-state', 'active');
  });

  it('renders cancellation buttons inside mobile sticky action bar for LOGAS confirmed bookings', async () => {
    // Log in as LOGAS Coordinator who manages GSG & Auditorium
    await api.auth.login({
      email: SEED_CREDENTIALS.logasCoordinator.email,
      password: SEED_CREDENTIALS.logasCoordinator.password,
    });

    // Locate a confirmed future public application and mark cancellation REQUESTED
    const confirmedApp = getDbSnapshot().applications.find(
      (a) =>
        a.facility_type === 'PUBLIC' &&
        a.booking_status === 'CONFIRMED' &&
        a.request_lifecycle === 'ACTIVE' &&
        Date.parse(a.end_iso) > Date.now(),
    );
    expect(confirmedApp).toBeDefined();

    const onDecideCancellation = vi.fn();
    const onCancelOperational = vi.fn();

    // Case 1: Confirmed booking without cancellation request -> CANCEL_OPERATIONAL in mobile bar
    mutateDb((draft) => {
      const target = draft.applications.find((a) => a.id === confirmedApp!.id);
      if (target) target.cancellation_status = 'NONE';
    });

    render(
      <ClientBootstrap>
        <AdminApplicationDetail
          roleMode="logas"
          applicationId={confirmedApp!.id}
          listPath="/admin/logas/pengajuan"
          calendarPath="/admin/logas/kalender"
          onDecideCancellation={onDecideCancellation}
          onCancelOperational={onCancelOperational}
        />
      </ClientBootstrap>,
    );

    const mobileBar1 = await screen.findByTestId('mobile-sticky-action-bar');
    const cancelOpBtn = within(mobileBar1).getByRole('button', {
      name: /Batalkan Booking Operasional/i,
    });
    fireEvent.click(cancelOpBtn);
    expect(onCancelOperational).toHaveBeenCalledTimes(1);

    // Case 2: Confirmed booking with cancellation REQUESTED -> Putuskan Pembatalan in mobile bar
    cleanup();
    mutateDb((draft) => {
      const target = draft.applications.find((a) => a.id === confirmedApp!.id);
      if (target) target.cancellation_status = 'REQUESTED';
    });

    render(
      <ClientBootstrap>
        <AdminApplicationDetail
          roleMode="logas"
          applicationId={confirmedApp!.id}
          listPath="/admin/logas/pengajuan"
          calendarPath="/admin/logas/kalender"
          onDecideCancellation={onDecideCancellation}
          onCancelOperational={onCancelOperational}
        />
      </ClientBootstrap>,
    );

    const mobileBar2 = await screen.findByTestId('mobile-sticky-action-bar');
    const decideCancelBtn = within(mobileBar2).getByRole('button', {
      name: /Putuskan Pembatalan/i,
    });
    fireEvent.click(decideCancelBtn);
    expect(onDecideCancellation).toHaveBeenCalledTimes(1);
  });
});
