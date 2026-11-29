import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { ClientBootstrap } from '@/components/overlays/ClientBootstrap';
import { AdminSessionProvider } from '@/components/shell/AdminSessionContext';
import { RoomRulesEditor } from '@/components/facilities/RoomRulesEditor';
import LogasOverviewPage from '@/app/admin/(protected)/logas/page';
import LogasApplicationsPage from '@/app/admin/(protected)/logas/pengajuan/page';
import LogasApplicationDetailPage from '@/app/admin/(protected)/logas/pengajuan/[id]/page';
import LogasCalendarPage from '@/app/admin/(protected)/logas/kalender/page';
import LogasBuildingsPage from '@/app/admin/(protected)/logas/gedung/page';
import LogasBuildingDetailPage from '@/app/admin/(protected)/logas/gedung/[id]/page';
import LogasRoomsPage from '@/app/admin/(protected)/logas/ruangan/page';
import { api } from '@/lib/api';
import { getDbSnapshot, resetDbToSeed } from '@/lib/engine/db';
import { SEED_CREDENTIALS } from '@/lib/engine/seed';
import { extractWibDateAndTime } from '@/lib/ui/date-time';

const mockPush = vi.fn();
const mockReplace = vi.fn();
let mockPathname = '/admin/logas';
let mockSearchParams = new URLSearchParams();
let mockParams: Record<string, string> = {};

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
  useParams: () => mockParams,
}));

async function loginAs(cred: { email: string; password: string }) {
  await api.auth.login({
    email: cred.email,
    password: cred.password,
  });
}

function renderWithAdminProviders(ui: React.ReactElement) {
  return render(
    <ClientBootstrap>
      <AdminSessionProvider>{ui}</AdminSessionProvider>
    </ClientBootstrap>,
  );
}

beforeEach(async () => {
  mockPush.mockReset();
  mockReplace.mockReset();
  mockPathname = '/admin/logas';
  mockSearchParams = new URLSearchParams();
  mockParams = {};
  resetDbToSeed();
  await loginAs(SEED_CREDENTIALS.logasCoordinator);
});

afterEach(() => {
  cleanup();
});

describe('L01 / L02 LOGAS pre-stage-2 privacy & anonymous aggregate demand', () => {
  it('hides pre-stage-2 PII on L01 & L02 while showing strictly anonymous aggregate counts on L01', async () => {
    mockPathname = '/admin/logas';
    renderWithAdminProviders(<LogasOverviewPage />);

    // Wait for stage-2 pending application (app-04) to render in L01 queue
    const stage2Items = await screen.findAllByText(
      /Rapat Pleno Evaluasi Program Kerja/i,
    );
    expect(stage2Items.length).toBeGreaterThan(0);

    // Anonymous pre-stage-2 aggregate section must appear with count badge
    expect(
      screen.getByText(/Permintaan Pra-Tahap Gedung \(Agregat Anonim\)/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/Total \d+ permintaan/i)).toBeInTheDocument();
    expect(
      screen.getAllByText(/\d+ pengajuan tahap surat/i).length,
    ).toBeGreaterThan(0);

    // Strictly ZERO pre-stage-2 applicant PII, event names, or references leaked into L01 DOM
    const bodyTextL01 = document.body.textContent ?? '';
    expect(bodyTextL01).not.toMatch(/Workshop Fotografi Jurnalistik/i);
    expect(bodyTextL01).not.toMatch(/Citra Dewi/i);
    expect(bodyTextL01).not.toMatch(/Resital Musik dan Paduan Suara Tahunan/i);
    expect(bodyTextL01).not.toMatch(/Nabila Putri/i);
    expect(bodyTextL01).not.toMatch(/Pameran Karya Seni dan Desain/i);
    expect(bodyTextL01).not.toMatch(/Maya Kartika/i);
    expect(bodyTextL01).not.toMatch(/AR-2026-0101|AR-2026-0103|AR-2026-0205/);
    // Zero PRD markers in visible UI
    expect(bodyTextL01).not.toMatch(/\b(L0[1-9]|L1[0-2]|M13|M15|M16|M22|M24)\b/);

    // Verify L02 (tab=all) also NEVER exposes pre-stage-2 NOT_SUBMITTED applications
    cleanup();
    mockPathname = '/admin/logas/pengajuan';
    mockSearchParams = new URLSearchParams('tab=all');
    renderWithAdminProviders(<LogasApplicationsPage />);

    expect(
      (await screen.findAllByText(/Rapat Pleno Evaluasi Program Kerja/i)).length,
    ).toBeGreaterThan(0);

    const bodyTextL02 = document.body.textContent ?? '';
    expect(bodyTextL02).not.toMatch(/Workshop Fotografi Jurnalistik/i);
    expect(bodyTextL02).not.toMatch(/Citra Dewi/i);
    expect(bodyTextL02).not.toMatch(/Pameran Karya Seni dan Desain/i);
    expect(bodyTextL02).not.toMatch(/Maya Kartika/i);
    expect(bodyTextL02).not.toMatch(/AR-2026-0101|AR-2026-0205/);
  });
});

describe('L03 LOGAS M13 booking confirmation & M22 atomic cancellation decision', () => {
  it('confirms stage-2 booking via M13 to Success Green CONFIRMED while preserving Info Blue ACC', async () => {
    mockPathname = '/admin/logas/pengajuan/app-04';
    mockParams = { id: 'app-04' };

    renderWithAdminProviders(<LogasApplicationDetailPage />);

    expect(
      await screen.findByRole('heading', {
        name: /Rapat Pleno Evaluasi Program Kerja/i,
      }),
    ).toBeInTheDocument();

    const confirmButtons = screen.getAllByRole('button', {
      name: /^Konfirmasi Booking$/i,
    });
    fireEvent.click(confirmButtons[0]!);

    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText(/Ringkasan Persetujuan Surat Aktif/i),
    ).toBeInTheDocument();

    const checkboxes = within(dialog).getAllByRole('checkbox');
    expect(checkboxes.length).toBe(3);
    for (const cb of checkboxes) {
      fireEvent.click(cb);
    }

    fireEvent.change(
      within(dialog).getByLabelText(/Catatan Publik \(terlihat pemohon\)/i),
      { target: { value: 'Ruang Rapat GSG terkonfirmasi untuk pleno.' } },
    );

    fireEvent.click(
      within(dialog).getByRole('button', { name: /^Konfirmasi Booking$/i }),
    );

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    // Strict status separation: Surat remains Info Blue, Booking turns Success Green
    const bookingBadge = await screen.findByText(
      /Booking: Booking terkonfirmasi/i,
    );
    expect(bookingBadge.closest('.status-badge')).toHaveAttribute(
      'data-tone',
      'success',
    );
    const letterBadge = screen.getByText(/Surat: Surat disetujui/i);
    expect(letterBadge.closest('.status-badge')).toHaveAttribute(
      'data-tone',
      'info',
    );

    // Verify DB state & confirmed calendar entry created
    const snap = getDbSnapshot();
    const updatedApp = snap.applications.find((a) => a.id === 'app-04')!;
    expect(updatedApp.booking_status).toBe('CONFIRMED');
    expect(
      snap.calendarEntries.some(
        (c) => c.application_id === 'app-04' && c.status === 'CONFIRMED',
      ),
    ).toBe(true);
  });

  it('approves cancellation request atomically via M22 and releases confirmed calendar slot', async () => {
    mockPathname = '/admin/logas/pengajuan/app-06';
    mockParams = { id: 'app-06' };

    // Confirm calendar entry exists before cancellation
    expect(
      getDbSnapshot().calendarEntries.some(
        (c) => c.application_id === 'app-06' && c.status === 'CONFIRMED',
      ),
    ).toBe(true);

    renderWithAdminProviders(<LogasApplicationDetailPage />);

    expect(
      await screen.findByRole('heading', {
        name: /Diskusi Persiapan Pekan Karya Tulis/i,
      }),
    ).toBeInTheDocument();

    const cancelDecisionButtons = screen.getAllByRole('button', {
      name: /Putuskan Pembatalan/i,
    });
    fireEvent.click(cancelDecisionButtons[0]!);

    const dialog = await screen.findByRole('dialog');
    // Displays applicant cancellation reason
    expect(
      within(dialog).getByText(/dijadwalkan ulang secara daring/i),
    ).toBeInTheDocument();

    // Default choice is APPROVE_CANCELLATION ("Setujui Pembatalan")
    fireEvent.click(
      within(dialog).getByRole('button', { name: /^Setujui Pembatalan$/i }),
    );

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    // Verify atomic slot release & closed lifecycle in DB
    const snap = getDbSnapshot();
    const updated = snap.applications.find((a) => a.id === 'app-06')!;
    expect(updated.cancellation_status).toBe('APPROVED');
    expect(updated.booking_status).toBe('CANCELLED');
    expect(updated.request_lifecycle).toBe('CLOSED');
    expect(
      snap.calendarEntries.some(
        (c) => c.application_id === 'app-06' && c.status === 'CONFIRMED',
      ),
    ).toBe(false);
  });
});

describe('L05 permission gating for Tambah Gedung', () => {
  it('shows Tambah Gedung for LOGAS Koordinator (can_create_public_buildings=true) and hides it for Petugas Gedung (false)', async () => {
    mockPathname = '/admin/logas/gedung';
    renderWithAdminProviders(<LogasBuildingsPage />);

    expect(
      await screen.findByRole('button', { name: /Tambah Gedung/i }),
    ).toBeInTheDocument();

    cleanup();

    // Switch to LOGAS Petugas Gedung (can_create_public_buildings: false)
    await loginAs(SEED_CREDENTIALS.logasGsg);
    mockPathname = '/admin/logas/gedung';
    renderWithAdminProviders(<LogasBuildingsPage />);

    // Wait for assigned building GSG to render
    expect((await screen.findAllByText(/Gedung Serba Guna/i)).length).toBeGreaterThan(0);

    // Tambah Gedung CTA must NOT be rendered
    expect(
      screen.queryByRole('button', { name: /Tambah Gedung/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: /Formulir Penuh/i }),
    ).not.toBeInTheDocument();
  });
});

describe('L04 M16 confirmed booking edit block (T60) vs M15/M24 block & external editing', () => {
  it(
    'prevents direct editing/deletion of confirmed bookings while allowing block & external edits via M15/M24',
    async () => {
    const snap = getDbSnapshot();
    const confirmedApp = snap.applications.find((a) => a.id === 'app-05')!;
    const targetDate = extractWibDateAndTime(confirmedApp.start_iso)!.date;

    // Seed a BLOCK and an EXTERNAL entry on the exact same day on Auditorium Utama
    await api.admin.createBlock({
      room_id: 'room-aud-utama',
      start_iso: `${targetDate}T13:00:00+07:00`,
      end_iso: `${targetDate}T15:00:00+07:00`,
      block_category: 'MAINTENANCE',
      reason_internal: 'Pengecekan sistem tata suara auditorium.',
      reason_public: 'Pemeliharaan audio',
    });
    await api.admin.createExternalSchedule({
      room_id: 'room-aud-utama',
      start_iso: `${targetDate}T16:00:00+07:00`,
      end_iso: `${targetDate}T18:00:00+07:00`,
      external_source_ref: 'SK-REKTOR-2026/099',
      external_category: 'Kegiatan Resmi Universitas',
      title_internal: 'Gladi Resik Senat Universitas',
      reason_internal: 'Koordinasi sekretariat universitas untuk sidang senat.',
    });

    mockPathname = '/admin/logas/kalender';
    mockSearchParams = new URLSearchParams(
      `room=room-aud-utama&date=${targetDate}&view=agenda`,
    );

    renderWithAdminProviders(<LogasCalendarPage />);

    // 1. Click confirmed REQUEST booking -> M16 must NOT show any edit or delete buttons (T60)
    const confirmedBtn = await screen.findByRole('button', {
      name: /Kuliah Umum Otomasi Industri/i,
    });
    fireEvent.click(confirmedBtn);

    let dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText(/Detail Booking Terkonfirmasi/i),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        /Booking terkonfirmasi tidak diubah langsung dari kalender/i,
      ),
    ).toBeInTheDocument();
    expect(
      within(dialog).queryByRole('button', { name: /Ubah/i }),
    ).not.toBeInTheDocument();
    expect(
      within(dialog).queryByRole('button', { name: /Hapus/i }),
    ).not.toBeInTheDocument();
    expect(
      within(dialog).getByRole('link', { name: /Buka Detail Pengajuan/i }),
    ).toHaveAttribute('href', '/admin/logas/pengajuan/app-05');

    fireEvent.click(within(dialog).getByRole('button', { name: /^Tutup$/i }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    // 2. Click BLOCK entry -> M16 shows "Ubah Blokir" -> swaps to M15
    const blockBtn = await screen.findByRole('button', {
      name: /Pengecekan sistem tata suara auditorium/i,
    });
    fireEvent.click(blockBtn);

    dialog = await screen.findByRole('dialog');
    fireEvent.click(
      within(dialog).getByRole('button', { name: /Ubah Blokir/i }),
    );
    expect(
      await screen.findByRole('heading', { name: /Ubah blokir jadwal/i }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Batal$/i }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    // 3. Click EXTERNAL entry -> M16 shows "Ubah Jadwal Eksternal" -> swaps to M24
    const extBtn = await screen.findByRole('button', {
      name: /Gladi Resik Senat Universitas/i,
    });
    fireEvent.click(extBtn);

    dialog = await screen.findByRole('dialog');
    fireEvent.click(
      within(dialog).getByRole('button', { name: /Ubah Jadwal Eksternal/i }),
    );
    expect(
      await screen.findByRole('heading', { name: /Ubah jadwal eksternal/i }),
    ).toBeInTheDocument();
  },
    15000,
  );

  it('preserves user inputs inside M15 when 409 fixed-overlap conflict occurs', async () => {
    const snap = getDbSnapshot();
    const confirmedApp = snap.applications.find((a) => a.id === 'app-05')!;
    const targetDate = extractWibDateAndTime(confirmedApp.start_iso)!.date;

    mockPathname = '/admin/logas/kalender';
    mockSearchParams = new URLSearchParams(
      `room=room-aud-utama&date=${targetDate}&view=agenda`,
    );

    renderWithAdminProviders(<LogasCalendarPage />);

    const blockTrigger = await screen.findByRole('button', {
      name: /^Blokir Jadwal$/i,
    });
    fireEvent.click(blockTrigger);

    const dialog = await screen.findByRole('dialog');
    // Select Auditorium Utama and overlapping 09:00-11:00 on app-05's confirmed date
    const roomSelect = await within(dialog).findByLabelText(/Ruangan/i);
    fireEvent.change(roomSelect, { target: { value: 'room-aud-utama' } });
    fireEvent.change(within(dialog).getByLabelText(/Tanggal/i), {
      target: { value: targetDate },
    });
    fireEvent.change(within(dialog).getByLabelText(/Jam mulai/i), {
      target: { value: '09:00' },
    });
    fireEvent.change(within(dialog).getByLabelText(/Jam selesai/i), {
      target: { value: '11:00' },
    });
    const internalReasonInput = within(dialog).getByLabelText(
      /Alasan Internal/i,
    );
    fireEvent.change(internalReasonInput, {
      target: { value: 'Uji bentrok perawatan darurat auditorium.' },
    });

    fireEvent.click(
      within(dialog).getByRole('button', { name: /^Simpan Blokir$/i }),
    );

    // 409 conflict alert shown while modal stays open and preserves user's reason input!
    expect(
      await within(dialog).findByText(/Blokir jadwal tidak dapat disimpan/i),
    ).toBeInTheDocument();
    expect(internalReasonInput).toHaveValue(
      'Uji bentrok perawatan darurat auditorium.',
    );
  });
});

describe('MasterFormDrawer + M23 dirty guard & RoomRulesEditor role gating', () => {
  it('opens MasterFormDrawer from L05, enforces M23 dirty guard on close, preserves edits on Stay, and closes on Leave', async () => {
    mockPathname = '/admin/logas/gedung';
    renderWithAdminProviders(<LogasBuildingsPage />);

    const addBtn = await screen.findByRole('button', {
      name: /Tambah Gedung/i,
    });
    fireEvent.click(addBtn);

    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByRole('button', { name: /Buka halaman penuh/i }),
    ).toBeInTheDocument();

    // Edit building name to mark form dirty
    const nameInput = within(dialog).getByLabelText(/Nama Gedung/i);
    fireEvent.change(nameInput, {
      target: { value: 'Gedung Inovasi Mahasiswa' },
    });

    // Attempt to close via X button -> M23 dirty guard appears
    fireEvent.click(
      within(dialog).getByRole('button', { name: /Tutup dialog/i }),
    );

    const dirtyGuard = await within(dialog).findByRole('alertdialog');
    expect(
      within(dirtyGuard).getByText(/Perubahan belum disimpan/i),
    ).toBeInTheDocument();

    // Choose Stay -> form remains open with unsaved value intact
    fireEvent.click(
      within(dirtyGuard).getByRole('button', { name: /Tetap di Formulir/i }),
    );
    expect(within(dialog).queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText(/Nama Gedung/i)).toHaveValue(
      'Gedung Inovasi Mahasiswa',
    );

    // Attempt to close again -> choose Leave -> drawer closes cleanly
    fireEvent.click(
      within(dialog).getByRole('button', { name: /Tutup dialog/i }),
    );
    const dirtyGuardAgain = await within(dialog).findByRole('alertdialog');
    fireEvent.click(
      within(dirtyGuardAgain).getByRole('button', {
        name: /Keluar Tanpa Menyimpan/i,
      }),
    );

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('opens RoomRulesEditor inside MasterFormDrawer from L07 and gates stage-2 docs strictly to LOGAS (hidden for Faculty)', async () => {
    mockPathname = '/admin/logas/ruangan';
    renderWithAdminProviders(<LogasRoomsPage />);

    const rulesButtons = await screen.findAllByRole('button', {
      name: /Atur Aturan/i,
    });
    fireEvent.click(rulesButtons[0]!);

    const dialog = await screen.findByRole('dialog');
    expect(
      await within(dialog).findByTestId('logas-stage2-documents-section'),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        /Dokumen Tambahan Tahap Pengajuan Gedung \(Tahap 2\)/i,
      ),
    ).toBeInTheDocument();

    // Verify Faculty mode hides stage-2 building documents section completely
    cleanup();
    await loginAs(SEED_CREDENTIALS.facultyFif);
    mockPathname = '/admin/fakultas/ruangan/room-fif-lab/aturan';

    renderWithAdminProviders(
      <RoomRulesEditor roleMode="faculty" roomId="room-fif-lab" />,
    );

    expect(
      await screen.findByRole('heading', {
        name: /Aturan & Jam Operasional/i,
      }),
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId('logas-stage2-documents-section'),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(/Dokumen Tambahan Tahap Pengajuan Gedung/i),
    ).not.toBeInTheDocument();
  });
});

describe('Fix Round 1 — 409 STALE_VERSION in PolicyDiffModal (M31) & MasterFormDrawer', () => {
  it(
    'keeps stale-conflict modal open in route mode (inDrawer=false) when 409 STALE_VERSION occurs inside M31 PolicyDiffModal',
    async () => {
      mockPathname = '/admin/logas/gedung/bld-gsg';
      mockParams = { id: 'bld-gsg' };
      renderWithAdminProviders(<LogasBuildingDetailPage />);

      const nameInput = await screen.findByLabelText(/Nama Gedung/i);
      fireEvent.change(nameInput, {
        target: { value: 'Gedung Serba Guna Diperbarui' },
      });

      // Concurrent update by another session bumps building version while form is dirty
      const currentBld = getDbSnapshot().buildings.find((b) => b.id === 'bld-gsg')!;
      await api.admin.updateBuilding('bld-gsg', {
        location: 'Lokasi Sesi Lain Terbaru',
        expected_version: currentBld.version,
      });

      fireEvent.click(
        screen.getByRole('button', { name: /^Simpan Perubahan$/i }),
      );

      // M31 PolicyDiffModal opens
      const diffDialog = await screen.findByRole('dialog');
      expect(
        within(diffDialog).getByText(/Konfirmasi perubahan gedung/i),
      ).toBeInTheDocument();

      // Confirm inside M31 -> hits 409 STALE_VERSION -> M20 stale-conflict MUST stay open!
      fireEvent.click(
        within(diffDialog).getByRole('button', { name: /^Simpan Perubahan$/i }),
      );

      expect(
        await screen.findByRole('heading', {
          name: /Data gedung telah diperbarui/i,
        }),
      ).toBeInTheDocument();

      // Reload button inside M20 refreshes the form to latest server state
      fireEvent.click(
        screen.getByRole('button', { name: /Muat Data Terbaru/i }),
      );
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });
      expect(await screen.findByLabelText(/Lokasi Gedung/i)).toHaveValue(
        'Lokasi Sesi Lain Terbaru',
      );
    },
    15000,
  );

  it(
    'shows inline reload banner inside MasterFormDrawer (inDrawer=true) on 409 STALE_VERSION without unmounting drawer',
    async () => {
      mockPathname = '/admin/logas/ruangan';
      renderWithAdminProviders(<LogasRoomsPage />);

      const rulesButtons = await screen.findAllByRole('button', {
        name: /Atur Aturan/i,
      });
      fireEvent.click(rulesButtons[0]!);

      const drawer = await screen.findByRole('dialog');
      const allowCrossSwitch = await within(drawer).findByRole('switch', {
        name: /Izinkan pemohon lintas fakultas/i,
      });
      fireEvent.click(allowCrossSwitch);

      // Concurrent policy update bumps version in DB
      const targetRoomId = getDbSnapshot().rooms[0]!.id;
      const currentPolicy = (await api.admin.getRoomPolicy(targetRoomId)).data;
      await api.admin.updateRoomPolicy(targetRoomId, {
        inherit_global: currentPolicy.inherit_global,
        opening_hours: currentPolicy.opening_hours,
        min_lead_time_hours: currentPolicy.min_lead_time_hours + 2,
        max_lead_time_days: currentPolicy.max_lead_time_days,
        max_duration_hours: currentPolicy.max_duration_hours,
        buffer_minutes: currentPolicy.buffer_minutes,
        allowed_applicant_categories: currentPolicy.allowed_applicant_categories,
        allow_cross_faculty: currentPolicy.allow_cross_faculty,
        requires_ditmawa_proof_on_acc:
          currentPolicy.requires_ditmawa_proof_on_acc,
        required_documents: currentPolicy.required_documents,
        expected_version: currentPolicy.version,
      });

      fireEvent.click(
        within(drawer).getByRole('button', { name: /^Simpan Aturan$/i }),
      );

      // Inline M31 diff confirmation inside drawer -> click Terapkan Aturan
      const applyBtn = await within(drawer).findByRole('button', {
        name: /^Terapkan Aturan$/i,
      });
      fireEvent.click(applyBtn);

      // Drawer remains mounted and displays inline stale reload AlertBanner (min-h-[44px] CTA)
      expect(
        await within(drawer).findByText(
          /Data berubah oleh sesi lain\. Muat ulang data terbaru sebelum melanjutkan\./i,
        ),
      ).toBeInTheDocument();
      expect(
        within(drawer).getByRole('button', { name: /Buka halaman penuh/i }),
      ).toBeInTheDocument();

      const reloadBtn = within(drawer).getByRole('button', {
        name: /Muat Ulang Data/i,
      });
      expect(reloadBtn.className).toContain('min-h-[44px]');
      fireEvent.click(reloadBtn);

      await waitFor(() => {
        expect(
          within(drawer).queryByText(/Data berubah oleh sesi lain/i),
        ).not.toBeInTheDocument();
      });
    },
    15000,
  );
});
