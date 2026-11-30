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
import { AlternativesListView } from '@/components/applications/AlternativesListView';
import { GuestAccessGate } from '@/components/applications/GuestAccessGate';
import { PrivateDetailView } from '@/components/applications/PrivateDetailView';
import { RecoveryComparisonView } from '@/components/applications/RecoveryComparisonView';
import { RevisionForm } from '@/components/applications/RevisionForm';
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
      screen.getByText(/Surat telah disahkan\. Alokasi ruangan belum dikonfirmasi oleh ASUS/i),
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

  it('detects server SLOT_UNAVAILABLE and room buffer_minutes conflicts instead of falsely showing available', async () => {
    await api.guest.exchangeAccess({
      access_code: SEED_GUEST_CODES['app-03']!,
      application_id: 'app-03',
    });
    const { data: accApp } = await api.guest.getApplication('app-03');

    // Add a 30-minute buffer to the room and an adjacent confirmed entry right at accApp.end_iso
    mutateDb((draft) => {
      const policy = draft.roomPolicies.find((p) => p.room_id === accApp.room_id);
      if (policy) {
        policy.inherit_global = false;
        policy.buffer_minutes = 30;
      }
      const endMs = Date.parse(accApp.end_iso);
      draft.calendarEntries.push({
        id: 'cal-buffer-test',
        room_id: accApp.room_id,
        room_name: accApp.room_name,
        building_id: accApp.building_id,
        owner_unit_id: accApp.owner_unit_id,
        source_type: 'REQUEST',
        start_iso: new Date(endMs + 10 * 60_000).toISOString(),
        end_iso: new Date(endMs + 70 * 60_000).toISOString(),
        status: 'CONFIRMED',
        title_public: 'Terpesan',
        version: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
    });

    render(
      <ClientBootstrap>
        <SubmitBuildingView application={accApp} onRefresh={async () => {}} />
      </ClientBootstrap>,
    );

    expect(
      await screen.findByText('Slot ruangan saat ini sudah tidak tersedia'),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('Slot ruangan masih tersedia untuk diteruskan'),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Ajukan ke Pengelola Gedung/i }),
    ).toBeDisabled();
  });
});

describe('Fix Round 1 — P09 timeline/CTA priority, P12 self-service validation, and P13 required M25 replacement guard', () => {
  it('sorts P09 timeline chronologically and promotes Lihat Alternatif to btn-primary on SLOT_UNAVAILABLE', async () => {
    await api.guest.exchangeAccess({
      access_code: SEED_GUEST_CODES['app-05']!,
      application_id: 'app-05',
    });
    const { data: confirmedApp } = await api.guest.getApplication('app-05');

    // Ensure explicit chronological timestamps across created -> letter ACC -> submit building -> booking confirmed
    const orderedApp = {
      ...confirmedApp,
      created_at: '2026-11-20T01:00:00.000Z',
      submitted_to_building_at: '2026-11-20T05:00:00.000Z',
      decisions: [
        {
          id: 'dec-b-confirm',
          application_id: confirmedApp.id,
          revision_id: confirmedApp.active_revision_id,
          stage: 'BOOKING' as const,
          action: 'CONFIRM',
          result: 'CONFIRMED',
          reason_public: 'Jadwal ruangan dikonfirmasi.',
          actor_label: 'Pengelola Gedung',
          actor_role: 'LOGAS' as const,
          timestamp: '2026-11-20T08:00:00.000Z',
        },
        {
          id: 'dec-l-approve',
          application_id: confirmedApp.id,
          revision_id: confirmedApp.active_revision_id,
          stage: 'LETTER' as const,
          action: 'APPROVE',
          result: 'APPROVED',
          reason_public: 'Surat disetujui.',
          actor_label: 'Admin Ditmawa',
          actor_role: 'DITMAWA' as const,
          timestamp: '2026-11-20T03:00:00.000Z',
        },
      ],
    };

    const { unmount } = render(
      <ClientBootstrap>
        <PrivateDetailView application={orderedApp} onRefresh={async () => {}} />
      </ClientBootstrap>,
    );

    const timeline = screen.getByRole('list', { name: 'Riwayat tahapan' });
    const textOrder = timeline.textContent ?? '';
    const idxCreated = textOrder.indexOf('Pengajuan diterima sistem');
    const idxLetter = textOrder.indexOf('Surat disahkan DKKA/Ditmawa');
    const idxSubmitted = textOrder.indexOf('Diteruskan ke pengelola gedung');
    const idxConfirmed = textOrder.indexOf(
      'Booking dikonfirmasi ASUS/pengelola gedung',
    );
    expect(idxCreated).toBeGreaterThanOrEqual(0);
    expect(idxLetter).toBeGreaterThan(idxCreated);
    expect(idxSubmitted).toBeGreaterThan(idxLetter);
    expect(idxConfirmed).toBeGreaterThan(idxSubmitted);

    unmount();

    // SLOT_UNAVAILABLE (Priority 5) must beat SUBMIT_TO_BUILDING (Priority 7)
    await api.guest.exchangeAccess({
      access_code: SEED_GUEST_CODES['app-03']!,
      application_id: 'app-03',
    });
    const { data: accApp } = await api.guest.getApplication('app-03');
    const conflictedAccApp = {
      ...accApp,
      conflict_state: 'SLOT_UNAVAILABLE' as const,
      allowed_actions: [
        'VIEW_PROOF' as const,
        'SUBMIT_TO_BUILDING' as const,
        'RECOVER_APPLICATION' as const,
      ],
    };

    render(
      <ClientBootstrap>
        <PrivateDetailView
          application={conflictedAccApp}
          onRefresh={async () => {}}
        />
      </ClientBootstrap>,
    );

    const altLink = screen.getByRole('link', { name: /Lihat Alternatif/i });
    const submitBldLink = screen.getByRole('link', {
      name: /Ajukan ke Pengelola Gedung/i,
    });
    expect(altLink.className).toContain('btn-primary');
    expect(submitBldLink.className).toContain('btn-secondary');
  });

  it('blocks opening M19 on P13 when required REPLACE documents have not been uploaded', async () => {
    // Pick a seeded active faculty room and align app-03 participant_count & amenities so recovery is feasible
    const db = getDbSnapshot();
    const facultyRoom = db.rooms.find(
      (r) => r.facility_type === 'FACULTY' && r.is_active && r.is_bookable,
    )!;
    expect(facultyRoom).toBeDefined();

    mutateDb((draft) => {
      const target = draft.applications.find((a) => a.id === 'app-03');
      if (target) {
        target.participant_count = Math.min(20, facultyRoom.capacity);
        target.required_amenities = facultyRoom.amenities.slice(0, 1);
      }
    });

    await api.guest.exchangeAccess({
      access_code: SEED_GUEST_CODES['app-03']!,
      application_id: 'app-03',
    });
    const { data: publicAccApp } = await api.guest.getApplication('app-03');

    render(
      <ClientBootstrap>
        <RecoveryComparisonView
          application={publicAccApp}
          onRefresh={async () => {}}
        />
      </ClientBootstrap>,
    );

    // Switch target room to a faculty room -> cross-unit reroute marks surat_permohonan as REPLACE
    const roomSelect = await screen.findByLabelText(/Ruangan Usulan/i);
    await waitFor(() => {
      expect(roomSelect.querySelector(`option[value="${facultyRoom.id}"]`)).not.toBeNull();
    });
    fireEvent.change(roomSelect, { target: { value: facultyRoom.id } });

    expect(
      await screen.findByText(/Dokumen wajib perlu diunggah sebelum menerapkan perubahan/i),
    ).toBeInTheDocument();

    // Check mandatory checkbox and click Terapkan Perubahan without uploading replacement
    fireEvent.click(
      screen.getByRole('checkbox', {
        name: /Saya memahami perubahan ini dapat memerlukan persetujuan ulang/i,
      }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: /Terapkan Perubahan/i }),
    );

    expect(
      await screen.findByText('Dokumen pengganti wajib belum lengkap'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Terapkan perubahan pemulihan' }),
    ).not.toBeInTheDocument();
  });

  it('rejects past dates in P12 self-service alternative search', async () => {
    await api.guest.exchangeAccess({
      access_code: SEED_GUEST_CODES['app-03']!,
      application_id: 'app-03',
    });
    const { data: accApp } = await api.guest.getApplication('app-03');

    render(
      <ClientBootstrap>
        <AlternativesListView
          application={accApp}
          onRefresh={async () => {}}
        />
      </ClientBootstrap>,
    );

    const dateInput = await screen.findByLabelText(/Tanggal/i);
    fireEvent.change(dateInput, { target: { value: '2020-01-01' } });
    fireEvent.click(
      screen.getByRole('button', { name: /Cari Alternatif Tersedia/i }),
    );

    expect(
      await screen.findByText(
        'Waktu mulai alternatif tidak boleh berada di masa lalu.',
      ),
    ).toBeInTheDocument();
  });

  it('maps server 422 snake_case field_errors and renders optional policy document slots in RevisionForm', async () => {
    mutateDb((draft) => {
      const target = draft.applications.find((a) => a.id === 'app-02');
      if (target) {
        target.requested_revision_fields = [
          'participant_count',
          'dokumen_pendukung',
        ];
      }
    });

    await api.guest.exchangeAccess({
      access_code: SEED_GUEST_CODES['app-02']!,
      application_id: 'app-02',
    });
    const { data: revApp } = await api.guest.getApplication('app-02');

    render(
      <ClientBootstrap>
        <RevisionForm application={revApp} onRefresh={async () => {}} />
      </ClientBootstrap>,
    );

    // Optional policy document slot requested by reviewer (not in initial submission) renders cleanly
    await waitFor(() => {
      expect(
        screen.getAllByText(/Dokumen Pendukung/i).length,
      ).toBeGreaterThanOrEqual(2);
    });
    expect(
      screen.getByText(/Belum ada berkas terunggah pada pengajuan awal/i),
    ).toBeInTheDocument();

    // Set participant_count above room capacity so server returns 422 { field_errors: { participant_count: ... } }
    const participantInput = screen.getByLabelText(/Perkiraan Jumlah Peserta/i);
    fireEvent.change(participantInput, { target: { value: '99999' } });

    fireEvent.click(
      screen.getByRole('button', { name: /^Kirim Revisi$/i }),
    );
    const modal = await screen.findByRole('dialog');
    fireEvent.click(
      within(modal).getByRole('checkbox', {
        name: /Saya menyatakan perubahan data dan dokumen revisi/i,
      }),
    );
    fireEvent.click(
      within(modal).getByRole('button', { name: /^Kirim Revisi$/i }),
    );

    // Server returns 422 { field_errors: { participant_count: ... } }
    await waitFor(() => {
      expect(
        within(modal).getByText(/melebihi kapasitas ruangan/i),
      ).toBeInTheDocument();
    });
    fireEvent.click(within(modal).getByRole('button', { name: /^Batal$/i }));

    // Verify mapped participantCount inline error renders on the input & FormErrorSummary
    await waitFor(() => {
      expect(
        screen.getAllByText(/melebihi kapasitas ruangan/i).length,
      ).toBeGreaterThanOrEqual(2);
    });
    expect(participantInput).toHaveAttribute('aria-invalid', 'true');
  });
});
