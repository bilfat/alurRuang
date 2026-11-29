import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { ClientBootstrap } from '@/components/overlays/ClientBootstrap';
import { GuestAccessGate } from '@/components/applications/GuestAccessGate';
import { PrivateDetailView } from '@/components/applications/PrivateDetailView';
import { SubmitBuildingView } from '@/components/applications/SubmitBuildingView';
import { TrackingLookup } from '@/components/applications/TrackingLookup';
import { TrackingResultsView } from '@/components/applications/TrackingResultsView';
import {
  clearTrackingStorage,
  writeTrackingStorage,
} from '@/components/applications/applicant-helpers';
import { api } from '@/lib/api';
import { getDbSnapshot, mutateDb, resetDbToSeed } from '@/lib/engine/db';
import { SEED_GUEST_CODES } from '@/lib/engine/seed';

const mockPush = vi.fn();
const mockReplace = vi.fn();
const mockRouter = {
  push: mockPush,
  replace: mockReplace,
  back: vi.fn(),
  refresh: vi.fn(),
};

vi.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
  usePathname: () => '/lacak',
  useSearchParams: () => new URLSearchParams(),
}));

beforeEach(() => {
  mockPush.mockReset();
  mockReplace.mockReset();
  clearTrackingStorage();
  window.history.replaceState(null, '', '/');
  resetDbToSeed();
});

afterEach(() => {
  clearTrackingStorage();
  window.history.replaceState(null, '', '/');
  cleanup();
});

describe('GuestAccessGate — StrictMode #access= stripping & zero private data flash', () => {
  it('exchanges #access= token safely under React.StrictMode, strips hash via history.replaceState, and authorizes view', async () => {
    const db = getDbSnapshot();
    const targetApp = db.applications.find((a) => a.id === 'app-03')!;
    expect(targetApp).toBeDefined();

    window.history.replaceState(
      null,
      '',
      `/pengajuan/app-03#access=${SEED_GUEST_CODES['app-03']}`,
    );
    expect(window.location.hash).toContain('#access=');

    render(
      <React.StrictMode>
        <ClientBootstrap>
          <GuestAccessGate applicationId="app-03">
            {({ application }) => (
              <div data-testid="private-secret">
                <span>{application.reference}</span>
                <span>{application.event_name}</span>
              </div>
            )}
          </GuestAccessGate>
        </ClientBootstrap>
      </React.StrictMode>,
    );

    // Fragment must be stripped immediately so token never lingers in URL/history
    await waitFor(() => {
      expect(window.location.hash).toBe('');
    });

    // Authorized private content renders after StrictMode double-mount effect
    const secretBox = await screen.findByTestId('private-secret');
    expect(secretBox).toHaveTextContent(targetApp.reference);
    expect(secretBox).toHaveTextContent(targetApp.event_name);
    expect(api.guest.getSession('app-03')).not.toBeNull();
  });

  it('never flashes private data when unauthenticated and immediately clears DOM on session revocation', async () => {
    const db = getDbSnapshot();
    const targetApp = db.applications.find((a) => a.id === 'app-03')!;

    render(
      <ClientBootstrap>
        <GuestAccessGate applicationId="app-03">
          {({ application }) => (
            <div data-testid="private-content">
              <p>{application.event_name}</p>
              <p>{application.applicant.email}</p>
            </div>
          )}
        </GuestAccessGate>
      </ClientBootstrap>,
    );

    // Locked screen + M05 verification dialog should appear with zero private data
    expect(
      await screen.findByText('Halaman pengajuan memerlukan verifikasi privat'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('private-content')).not.toBeInTheDocument();
    expect(screen.queryByText(targetApp.event_name)).not.toBeInTheDocument();
    expect(
      screen.queryByText(targetApp.applicant.email),
    ).not.toBeInTheDocument();

    // Now exchange access legitimately via API and trigger DB update -> becomes authorized
    await act(async () => {
      await api.guest.exchangeAccess({
        access_code: SEED_GUEST_CODES['app-03']!,
        application_id: 'app-03',
      });
      mutateDb(() => {});
    });

    expect(await screen.findByTestId('private-content')).toBeInTheDocument();

    // Revoke session & trigger DB update -> private DOM must disappear immediately
    await act(async () => {
      api.guest.clearSession();
      mutateDb(() => {});
    });

    await waitFor(() => {
      expect(screen.queryByTestId('private-content')).not.toBeInTheDocument();
    });
    expect(screen.queryByText(targetApp.event_name)).not.toBeInTheDocument();
  });
});

describe('Tracking P07/P08 — multi-match and single-match privacy guarantees', () => {
  it('hides list and match count on MULTIPLE_MATCHES and prompts private access verification', async () => {
    render(
      <ClientBootstrap>
        <TrackingLookup />
      </ClientBootstrap>,
    );

    fireEvent.change(screen.getByLabelText(/Nama Pemohon/i), {
      target: { value: 'Andi Pratama' },
    });
    fireEvent.change(screen.getByLabelText(/Nama Kegiatan/i), {
      target: { value: 'Rapat Koordinasi Tahunan' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Cari Pengajuan/i }));

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith('/lacak/hasil');
    });

    cleanup();

    render(
      <ClientBootstrap>
        <TrackingResultsView />
      </ClientBootstrap>,
    );

    expect(
      await screen.findByText(
        /Ditemukan lebih dari satu pengajuan dengan nama serupa\. Masukkan kode akses privat untuk membuka pengajuan yang tepat\./i,
      ),
    ).toBeInTheDocument();

    // Zero disclosure of matching references, emails, or count
    expect(screen.queryByText('AR-2026-0401')).not.toBeInTheDocument();
    expect(screen.queryByText('AR-2026-0402')).not.toBeInTheDocument();
    expect(
      screen.queryByText(/andi\.pratama/i),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Masukkan Kode Akses Privat/i }),
    ).toBeInTheDocument();
  });

  it('shows only minimal status summary on SINGLE_MATCH without leaking PII or private code', async () => {
    const db = getDbSnapshot();
    const singleApp = db.applications.find((a) => a.id === 'app-03')!;

    writeTrackingStorage({
      response: {
        status: 'SINGLE_MATCH',
        summary: {
          reference: singleApp.reference,
          facility_type: singleApp.facility_type,
          letter_status: singleApp.letter_status,
          booking_status: singleApp.booking_status,
          conflict_state: singleApp.conflict_state,
          cancellation_status: singleApp.cancellation_status,
          request_lifecycle: singleApp.request_lifecycle,
          updated_at: singleApp.updated_at,
        },
      },
      looked_up_at: new Date().toISOString(),
    });

    render(
      <ClientBootstrap>
        <TrackingResultsView />
      </ClientBootstrap>,
    );

    expect(await screen.findByText(singleApp.reference)).toBeInTheDocument();
    expect(screen.queryByText(singleApp.applicant.email)).not.toBeInTheDocument();
    expect(screen.queryByText(singleApp.applicant.full_name)).not.toBeInTheDocument();
    expect(screen.queryByText(SEED_GUEST_CODES['app-03']!)).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Verifikasi & Lihat Detail/i }),
    ).toBeInTheDocument();
  });
});

describe('PrivateDetailView (P09) — separated Info Blue ACC vs Success Green Confirmed & priority next action', () => {
  it('renders Info Blue ACC and Neutral NOT_SUBMITTED with stage-2 building CTA for public ACC application', async () => {
    await api.guest.exchangeAccess({
      access_code: SEED_GUEST_CODES['app-03']!,
      application_id: 'app-03',
    });
    const { data: app } = await api.guest.getApplication('app-03');

    render(
      <ClientBootstrap>
        <PrivateDetailView application={app} onRefresh={async () => {}} />
      </ClientBootstrap>,
    );

    const suratBadge = screen.getByText('Surat: Surat disetujui').closest('.status-badge');
    const bookingBadge = screen
      .getByText('Booking: Belum diajukan ke gedung')
      .closest('.status-badge');

    expect(suratBadge).toHaveAttribute('data-tone', 'info');
    expect(bookingBadge).toHaveAttribute('data-tone', 'neutral');

    // Never mislabel ACC as booked
    expect(screen.queryByText(/Peminjaman berhasil/i)).not.toBeInTheDocument();
    expect(
      screen.getByText(/Surat disetujui\. Peminjaman belum dikonfirmasi/i),
    ).toBeInTheDocument();

    const submitBuildingLink = screen.getByRole('link', {
      name: /Ajukan ke Pengelola Gedung/i,
    });
    expect(submitBuildingLink).toHaveAttribute(
      'href',
      '/pengajuan/app-03/ajukan-gedung',
    );
  });

  it('renders separate Info Blue Surat and Success Green Booking badges for confirmed application', async () => {
    await api.guest.exchangeAccess({
      access_code: SEED_GUEST_CODES['app-05']!,
      application_id: 'app-05',
    });
    const { data: app } = await api.guest.getApplication('app-05');

    render(
      <ClientBootstrap>
        <PrivateDetailView application={app} onRefresh={async () => {}} />
      </ClientBootstrap>,
    );

    const suratBadge = screen.getByText('Surat: Surat disetujui').closest('.status-badge');
    const bookingBadge = screen
      .getByText('Booking: Booking terkonfirmasi')
      .closest('.status-badge');

    expect(suratBadge).toHaveAttribute('data-tone', 'info');
    expect(bookingBadge).toHaveAttribute('data-tone', 'success');

    const proofLink = screen.getByRole('link', {
      name: /Lihat Bukti & Dokumen/i,
    });
    expect(proofLink).toHaveAttribute('href', '/pengajuan/app-05/bukti');
  });
});

describe('SubmitBuildingView (P11) — strict guard against faculty and non-ACC applications', () => {
  it('blocks and redirects faculty applications back to P09', async () => {
    await api.guest.exchangeAccess({
      access_code: SEED_GUEST_CODES['app-15']!,
      application_id: 'app-15',
    });
    const { data: facultyApp } = await api.guest.getApplication('app-15');
    expect(facultyApp.facility_type).toBe('FACULTY');

    render(
      <ClientBootstrap>
        <SubmitBuildingView
          application={facultyApp}
          onRefresh={async () => {}}
        />
      </ClientBootstrap>,
    );

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/pengajuan/app-15');
    });
    expect(
      screen.queryByRole('button', { name: /Ajukan ke Pengelola Gedung/i }),
    ).not.toBeInTheDocument();
  });

  it('blocks and redirects public applications whose letter is not yet APPROVED', async () => {
    await api.guest.exchangeAccess({
      access_code: SEED_GUEST_CODES['app-01']!,
      application_id: 'app-01',
    });
    const { data: pendingApp } = await api.guest.getApplication('app-01');
    expect(pendingApp.facility_type).toBe('PUBLIC');
    expect(pendingApp.letter_status).toBe('PENDING_REVIEW');

    render(
      <ClientBootstrap>
        <SubmitBuildingView
          application={pendingApp}
          onRefresh={async () => {}}
        />
      </ClientBootstrap>,
    );

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/pengajuan/app-01');
    });
    expect(
      screen.queryByRole('button', { name: /Ajukan ke Pengelola Gedung/i }),
    ).not.toBeInTheDocument();
  });

  it('renders stage-2 building submission screen for eligible public ACC application', async () => {
    await api.guest.exchangeAccess({
      access_code: SEED_GUEST_CODES['app-03']!,
      application_id: 'app-03',
    });
    const { data: accApp } = await api.guest.getApplication('app-03');

    render(
      <ClientBootstrap>
        <SubmitBuildingView application={accApp} onRefresh={async () => {}} />
      </ClientBootstrap>,
    );

    expect(mockReplace).not.toHaveBeenCalled();
    expect(
      await screen.findByText('Surat disetujui — peminjaman belum dikonfirmasi'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Ajukan ke Pengelola Gedung/i }),
    ).toBeInTheDocument();
  });
});
