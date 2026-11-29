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
import FacultyOverviewPage from '@/app/admin/(protected)/fakultas/page';
import FacultyApplicationsPage from '@/app/admin/(protected)/fakultas/pengajuan/page';
import FacultyApplicationDetailPage from '@/app/admin/(protected)/fakultas/pengajuan/[id]/page';
import FacultyCalendarPage from '@/app/admin/(protected)/fakultas/kalender/page';
import FacultyBuildingsPage from '@/app/admin/(protected)/fakultas/gedung/page';
import FacultyRoomsPage from '@/app/admin/(protected)/fakultas/ruangan/page';
import FacultyRoomRulesPage from '@/app/admin/(protected)/fakultas/ruangan/[id]/aturan/page';
import FacultyHistoryPage from '@/app/admin/(protected)/fakultas/riwayat/page';
import { api } from '@/lib/api';
import { getDbSnapshot, resetDbToSeed } from '@/lib/engine/db';
import { SEED_CREDENTIALS } from '@/lib/engine/seed';
import { extractWibDateAndTime } from '@/lib/ui/date-time';

const mockPush = vi.fn();
const mockReplace = vi.fn();
let mockPathname = '/admin/fakultas';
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
  mockPathname = '/admin/fakultas';
  mockSearchParams = new URLSearchParams();
  mockParams = {};
  resetDbToSeed();
  await loginAs(SEED_CREDENTIALS.facultyFif);
});

afterEach(() => {
  cleanup();
});

describe('F01 / F02 Fakultas scope isolation & zero 2-stage artifacts', () => {
  it('shows only assigned FIF scope on F01 & F02, hides FEB and Ditmawa/public letters, and never shows ACC belum submit gedung', async () => {
    mockPathname = '/admin/fakultas';
    renderWithAdminProviders(<FacultyOverviewPage />);

    expect(
      await screen.findByRole('heading', {
        name: /Overview Kemahasiswaan Fakultas/i,
      }),
    ).toBeInTheDocument();

    // Active faculty scope header displays FIF
    expect(screen.getByText(/Fakultas Informatika/i)).toBeInTheDocument();

    // Wait for FIF pending application (app-15) to render in F01 queue
    const fifQueueItems = await screen.findAllByText(
      /Klinik Pemrograman Kompetitif/i,
    );
    expect(fifQueueItems.length).toBeGreaterThan(0);

    const bodyTextF01 = document.body.textContent ?? '';
    // Zero "ACC belum submit gedung" or pre-stage-2 aggregate panel
    expect(bodyTextF01).not.toMatch(/ACC belum submit gedung/i);
    expect(bodyTextF01).not.toMatch(/Permintaan Pra-Tahap Gedung/i);
    // Zero FEB data
    expect(bodyTextF01).not.toMatch(/Bedah Kasus Strategi Bisnis Berkelanjutan/i);
    expect(bodyTextF01).not.toMatch(/AR-2026-0304/);
    // Zero public/Ditmawa letters
    expect(bodyTextF01).not.toMatch(/Workshop Fotografi Jurnalistik/i);
    expect(bodyTextF01).not.toMatch(/Rapat Pleno Evaluasi Program Kerja/i);
    expect(bodyTextF01).not.toMatch(/AR-2026-0101|AR-2026-0201/);
    // Zero PRD markers in visible UI
    expect(bodyTextF01).not.toMatch(/\b(F0[1-9]|F1[0-2]|M14|M15|M16|M20|M22)\b/);

    // Verify F02 (tab=all) as FIF only shows FIF applications
    cleanup();
    mockPathname = '/admin/fakultas/pengajuan';
    mockSearchParams = new URLSearchParams('tab=all');
    renderWithAdminProviders(<FacultyApplicationsPage />);

    expect(
      (await screen.findAllByText(/Klinik Pemrograman Kompetitif/i)).length,
    ).toBeGreaterThan(0);
    const bodyTextF02Fif = document.body.textContent ?? '';
    expect(bodyTextF02Fif).toMatch(/AR-2026-0301/);
    expect(bodyTextF02Fif).toMatch(/AR-2026-0302/);
    expect(bodyTextF02Fif).not.toMatch(/AR-2026-0304/);
    expect(bodyTextF02Fif).not.toMatch(/Bedah Kasus Strategi Bisnis Berkelanjutan/i);
    expect(bodyTextF02Fif).not.toMatch(/AR-2026-0101|AR-2026-0201/);

    // Switch to FEB account and verify FIF data is completely isolated
    cleanup();
    await loginAs(SEED_CREDENTIALS.facultyFeb);
    mockPathname = '/admin/fakultas/pengajuan';
    mockSearchParams = new URLSearchParams('tab=all');
    renderWithAdminProviders(<FacultyApplicationsPage />);

    expect(
      (await screen.findAllByText(/Bedah Kasus Strategi Bisnis Berkelanjutan/i))
        .length,
    ).toBeGreaterThan(0);
    const bodyTextF02Feb = document.body.textContent ?? '';
    expect(bodyTextF02Feb).toMatch(/AR-2026-0304/);
    expect(bodyTextF02Feb).not.toMatch(/Klinik Pemrograman Kompetitif/i);
    expect(bodyTextF02Feb).not.toMatch(/AR-2026-0301|AR-2026-0302/);
  });
});

describe('F03 Fakultas atomic approval via M14 & 409 -> M20 rollback safety', () => {
  it('transitions BOTH letter_status (APPROVED info blue) and booking_status (CONFIRMED success green) in a single atomic transaction', async () => {
    mockPathname = '/admin/fakultas/pengajuan/app-15';
    mockParams = { id: 'app-15' };

    renderWithAdminProviders(<FacultyApplicationDetailPage />);

    expect(
      await screen.findByRole('heading', {
        name: /Klinik Pemrograman Kompetitif/i,
      }),
    ).toBeInTheDocument();

    const approveButtons = screen.getAllByRole('button', {
      name: /Setujui & Konfirmasi Booking/i,
    });
    fireEvent.click(approveButtons[0]!);

    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText(
        /Persetujuan satu jalur: surat disetujui sekaligus mengonfirmasi peminjaman ruangan dalam satu transaksi/i,
      ),
    ).toBeInTheDocument();
    expect(within(dialog).getByText(/^Surat disetujui$/i)).toBeInTheDocument();
    expect(
      within(dialog).getByText(/^Booking terkonfirmasi$/i),
    ).toBeInTheDocument();

    const checkboxes = within(dialog).getAllByRole('checkbox');
    expect(checkboxes.length).toBe(3);
    for (const cb of checkboxes) {
      fireEvent.click(cb);
    }

    fireEvent.change(
      within(dialog).getByLabelText(/Catatan Publik \(terlihat pemohon\)/i),
      { target: { value: 'Surat dan ruang diskusi FIF disetujui.' } },
    );

    fireEvent.click(
      within(dialog).getByRole('button', {
        name: /Setujui Surat & Konfirmasi Booking/i,
      }),
    );

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    const letterBadge = await screen.findByText(/Surat: Surat disetujui/i);
    expect(letterBadge.closest('.status-badge')).toHaveAttribute(
      'data-tone',
      'info',
    );
    const bookingBadge = screen.getByText(
      /Booking: Booking terkonfirmasi/i,
    );
    expect(bookingBadge.closest('.status-badge')).toHaveAttribute(
      'data-tone',
      'success',
    );

    const snap = getDbSnapshot();
    const updatedApp = snap.applications.find((a) => a.id === 'app-15')!;
    expect(updatedApp.letter_status).toBe('APPROVED');
    expect(updatedApp.booking_status).toBe('CONFIRMED');
    expect(
      snap.calendarEntries.some(
        (c) => c.application_id === 'app-15' && c.status === 'CONFIRMED',
      ),
    ).toBe(true);
  });

  it('on 409 slot conflict leaves NEITHER letter nor booking approved and opens M20 stale-conflict modal', async () => {
    mockPathname = '/admin/fakultas/pengajuan/app-16';
    mockParams = { id: 'app-16' };

    renderWithAdminProviders(<FacultyApplicationDetailPage />);

    expect(
      await screen.findByRole('heading', {
        name: /Lokakarya Pengujian Keamanan Aplikasi Web/i,
      }),
    ).toBeInTheDocument();

    // Open M14 for app-16 while it is still PENDING_REVIEW + PENDING
    const approveButtons = screen.getAllByRole('button', {
      name: /Setujui & Konfirmasi Booking/i,
    });
    fireEvent.click(approveButtons[0]!);

    const dialog = await screen.findByRole('dialog');
    for (const cb of within(dialog).getAllByRole('checkbox')) {
      fireEvent.click(cb);
    }

    // Simulate competing app-17 taking the exact same Lab Multimedia FIF slot first
    const app17 = getDbSnapshot().applications.find((a) => a.id === 'app-17')!;
    await api.admin.decideApplication('app-17', {
      action: 'APPROVE_ATOMIC',
      expected_version: app17.version,
      checklist_confirmed: true,
    });

    // Now submit M14 for app-16 -> must fail with 409 SLOT_CONFLICT and transition to M20
    fireEvent.click(
      within(dialog).getByRole('button', {
        name: /Setujui Surat & Konfirmasi Booking/i,
      }),
    );

    await waitFor(() => {
      const activeDialog = screen.getByRole('dialog');
      expect(
        within(activeDialog).getByText(/Slot ruangan tidak lagi tersedia/i),
      ).toBeInTheDocument();
      expect(
        within(activeDialog).getByRole('button', {
          name: /Muat Data Terbaru/i,
        }),
      ).toBeInTheDocument();
    });

    // Zero partial approval: app-16 stays PENDING_REVIEW + PENDING with no confirmed calendar entry
    const snap = getDbSnapshot();
    const app16After = snap.applications.find((a) => a.id === 'app-16')!;
    expect(app16After.letter_status).toBe('PENDING_REVIEW');
    expect(app16After.booking_status).toBe('PENDING');
    expect(
      snap.calendarEntries.some(
        (c) => c.application_id === 'app-16' && c.status === 'CONFIRMED',
      ),
    ).toBe(false);
  });
});

describe('F09 RoomRulesEditor in faculty mode', () => {
  it('hides stage-2 building documents and Ditmawa ACC proof requirement toggle', async () => {
    mockPathname = '/admin/fakultas/ruangan/room-fif-diskusi/aturan';
    mockParams = { id: 'room-fif-diskusi' };

    renderWithAdminProviders(<FacultyRoomRulesPage />);

    expect(
      await screen.findByRole('heading', {
        name: /Aturan & Jam Operasional/i,
      }),
    ).toBeInTheDocument();

    const bodyText = document.body.textContent ?? '';
    expect(bodyText).not.toMatch(/Dokumen Tambahan Tahap Pengajuan Gedung/i);
    expect(bodyText).not.toMatch(/Wajibkan Unggahan Bukti ACC Ditmawa/i);
    expect(bodyText).not.toMatch(/\b(F09|M23|M31)\b/);
  });
});

describe('F04 Kalender Ruangan Fakultas & M15 KULIAH block type', () => {
  it('includes KULIAH block category in M15 and limits rooms strictly to active faculty scope', async () => {
    mockPathname = '/admin/fakultas/kalender';
    renderWithAdminProviders(<FacultyCalendarPage />);

    expect(
      await screen.findByRole('heading', { name: /Kalender Ruangan Fakultas/i }),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: /Blokir \/ Jadwal Kuliah/i }),
    );

    const dialog = await screen.findByRole('dialog');
    const roomSelect = within(dialog).getByLabelText(/Ruangan/i) as HTMLSelectElement;
    await waitFor(() => {
      expect(roomSelect.options.length).toBeGreaterThan(0);
    });

    const roomLabels = Array.from(roomSelect.options).map((o) => o.text);
    // Only FIF rooms present; zero FEB or public GSG/Auditorium rooms
    expect(roomLabels.some((l) => /Ruang Diskusi FIF/i.test(l))).toBe(true);
    expect(roomLabels.some((l) => /Aula Mini FEB/i.test(l))).toBe(false);
    expect(roomLabels.some((l) => /Auditorium|Gedung Serba Guna/i.test(l))).toBe(
      false,
    );

    const categorySelect = within(dialog).getByLabelText(
      /Kategori Blokir/i,
    ) as HTMLSelectElement;
    const categoryValues = Array.from(categorySelect.options).map(
      (o) => o.value,
    );
    expect(categoryValues).toContain('KULIAH');

    fireEvent.change(categorySelect, { target: { value: 'KULIAH' } });

    const targetDate =
      extractWibDateAndTime(
        new Date(Date.now() + 18 * 24 * 60 * 60 * 1000).toISOString(),
      )?.date ?? '2026-12-20';
    fireEvent.change(within(dialog).getByLabelText(/Tanggal/i), {
      target: { value: targetDate },
    });
    fireEvent.change(within(dialog).getByLabelText(/Jam Mulai/i), {
      target: { value: '08:00' },
    });
    fireEvent.change(within(dialog).getByLabelText(/Jam Selesai/i), {
      target: { value: '10:00' },
    });
    fireEvent.change(within(dialog).getByLabelText(/Alasan Internal/i), {
      target: { value: 'Perkuliahan Algoritma Lanjut Semester Ganjil' },
    });

    fireEvent.click(
      within(dialog).getByRole('button', { name: /Simpan Blokir/i }),
    );

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    const createdBlock = getDbSnapshot().calendarEntries.find(
      (c) =>
        c.source_type === 'BLOCK' &&
        c.block_category === 'KULIAH' &&
        c.reason_internal === 'Perkuliahan Algoritma Lanjut Semester Ganjil',
    );
    expect(createdBlock).toBeDefined();
    expect(createdBlock?.owner_unit_id).toBe('unit-fif');
  });
});

describe('F05 / F07 / F12 Fakultas buildings, rooms, and history', () => {
  it('scopes F05 buildings, F07 rooms, and F12 history to assigned faculty', async () => {
    mockPathname = '/admin/fakultas/gedung';
    renderWithAdminProviders(<FacultyBuildingsPage />);
    expect(
      (await screen.findAllByText(/Gedung Fakultas Informatika/i)).length,
    ).toBeGreaterThan(0);
    expect(document.body.textContent ?? '').not.toMatch(/Gedung Fakultas Ekonomi/i);

    cleanup();
    mockPathname = '/admin/fakultas/ruangan';
    renderWithAdminProviders(<FacultyRoomsPage />);
    expect(
      (await screen.findAllByText(/Ruang Diskusi FIF/i)).length,
    ).toBeGreaterThan(0);
    expect(document.body.textContent ?? '').not.toMatch(/Aula Mini FEB/i);

    cleanup();
    mockPathname = '/admin/fakultas/riwayat';
    renderWithAdminProviders(<FacultyHistoryPage />);
    expect(
      await screen.findByRole('heading', {
        name: /Riwayat Peminjaman & Operasional Fakultas/i,
      }),
    ).toBeInTheDocument();
  });
});
