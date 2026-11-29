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
import { AdminSessionProvider } from '@/components/shell/AdminSessionContext';
import LogasConflictsPage from '@/app/admin/(protected)/logas/konflik/page';
import LogasConflictDetailPage from '@/app/admin/(protected)/logas/konflik/[id]/page';
import FacultyConflictsPage from '@/app/admin/(protected)/fakultas/konflik/page';
import FacultyConflictDetailPage from '@/app/admin/(protected)/fakultas/konflik/[id]/page';
import { api } from '@/lib/api';
import { getDbSnapshot, mutateDb, resetDbToSeed } from '@/lib/engine/db';
import { recalculateConflicts } from '@/lib/engine/state-machine';
import { SEED_CREDENTIALS } from '@/lib/engine/seed';
import { registerQaHooks } from '@/lib/engine/test-hooks';
import { extractWibDateAndTime, toWibIso } from '@/lib/ui/date-time';

const mockPush = vi.fn();
const mockReplace = vi.fn();
let mockPathname = '/admin/logas/konflik';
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

const PRD_MARKER_REGEX =
  /\b(?:P(?:0[1-9]|1[0-6])|A0[1-4]|X0[1-3]|D0[1-6]|L(?:0[1-9]|1[0-2])|F(?:0[1-9]|1[0-2])|S0[1-7]|M(?:0[1-9]|[1-2]\d|3[0-8])|B(?:0[1-9]|1[0-2]))\b/;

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
  mockPathname = '/admin/logas/konflik';
  mockSearchParams = new URLSearchParams();
  mockParams = {};
  registerQaHooks();
  window.__alurRuangQA?.clearFaults();
  resetDbToSeed();
  await loginAs(SEED_CREDENTIALS.logasCoordinator);
});

afterEach(() => {
  window.__alurRuangQA?.clearFaults();
  cleanup();
});

describe('L10 / L11 5-event GSG conflict, pre-stage-2 anonymity & deterministic optimizer', () => {
  it('lists GSG conflict on L10 with ?from= link preservation and hides pre-stage-2 PII', async () => {
    mockPathname = '/admin/logas/konflik';
    renderWithAdminProviders(<LogasConflictsPage />);

    const roomMatches = await screen.findAllByText(/Aula Utama GSG/i);
    expect(roomMatches.length).toBeGreaterThan(0);

    // Pre-stage-2 aggregate count is visible without any PII
    expect(
      screen.getAllByText(/pra-tahap gedung \(anonim\)/i).length,
    ).toBeGreaterThan(0);

    const bodyText = document.body.textContent ?? '';
    expect(bodyText).not.toMatch(/Pameran Karya Seni dan Desain/i);
    expect(bodyText).not.toMatch(/Maya Kartika/i);
    expect(bodyText).not.toMatch(/AR-2026-0205/);
    expect(bodyText).not.toMatch(PRD_MARKER_REGEX);

    const workspaceLinks = screen.getAllByRole('link', {
      name: /Buka Workspace/i,
    });
    expect(workspaceLinks[0]).toHaveAttribute(
      'href',
      expect.stringMatching(/^\/admin\/logas\/konflik\/.+from=/),
    );
  });

  it('isolates pre-stage-2 Event E on L11, polls M32 job to SUCCEEDED, allocates B & C, lists D unallocated, and sends per-request offer via M18 without auto-confirming', async () => {
    const conflicts = await api.admin.listConflicts({});
    const gsgGroup = conflicts.items.find((g) => g.room_id === 'room-gsg-utama');
    expect(gsgGroup).toBeDefined();

    mockPathname = `/admin/logas/konflik/${gsgGroup!.id}`;
    mockParams = { id: gsgGroup!.id };

    renderWithAdminProviders(<LogasConflictDetailPage />);

    expect(
      await screen.findByRole('heading', {
        name: /Konflik Jadwal: Aula Utama GSG/i,
      }),
    ).toBeInTheDocument();

    // 3 factual KPI cards
    expect(screen.getByText('Permintaan bersaing')).toBeInTheDocument();
    expect(screen.getByText('Dapat ditindak')).toBeInTheDocument();
    expect(screen.getByText('Slot terkunci')).toBeInTheDocument();

    // Actionable events B, C, D appear; fixed Event A appears in timeline
    expect(screen.getAllByText(/AR-2026-0202/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/AR-2026-0203/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/AR-2026-0204/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/AR-2026-0201/).length).toBeGreaterThan(0);

    // Event E (pre-stage-2) must ONLY appear as non-selectable anonymous aggregate row
    const anonRow = screen.getByTestId('anonymous-prestage2-row');
    expect(anonRow).toHaveTextContent(/Agregat Anonim/i);
    expect(within(anonRow).queryByRole('checkbox')).not.toBeInTheDocument();

    const initialBody = document.body.textContent ?? '';
    expect(initialBody).not.toMatch(/Pameran Karya Seni dan Desain/i);
    expect(initialBody).not.toMatch(/Maya Kartika/i);
    expect(initialBody).not.toMatch(/AR-2026-0205/);
    expect(initialBody).not.toMatch(PRD_MARKER_REGEX);

    // Open M32 RunOptimizerModal
    fireEvent.click(
      screen.getByRole('button', { name: /^Jalankan Optimasi$/i }),
    );

    const m32Dialog = await screen.findByRole('dialog');
    expect(
      within(m32Dialog).getByText(
        /Optimasi tidak mengonfirmasi booking atau menyetujui surat secara otomatis/i,
      ),
    ).toBeInTheDocument();
    expect(within(m32Dialog).getByText(/3 pengajuan/i)).toBeInTheDocument();

    fireEvent.click(
      within(m32Dialog).getByRole('button', { name: /^Jalankan Optimasi$/i }),
    );

    // M32 closes and workspace polls job to SUCCEEDED
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    expect(
      await screen.findByText(/Rekomendasi Alokasi Alternatif/i, {}, { timeout: 3500 }),
    ).toBeInTheDocument();

    // Job status badges & real elapsed seconds visible (no fake %)
    expect(screen.getByText(/^Selesai$/i)).toBeInTheDocument();
    expect(screen.getByText(/Optimal \(batas pencarian tuntas\)/i)).toBeInTheDocument();
    expect(screen.getByText(/\d+\.\d dtk/i)).toBeInTheDocument();

    // Event B -> Auditorium Utama; Event C -> Aula Utama GSG shifted; Event D -> unallocated with reason
    expect(screen.getAllByText(/Auditorium Utama/i).length).toBeGreaterThan(0);
    expect(
      screen.getByText(/Permintaan Belum Teralokasi/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /Ruangan dan jadwal terkunci tanpa fleksibilitas/i,
      ),
    ).toBeInTheDocument();

    // Strictly NO "Approve All" / "Kirim Semua" button
    expect(
      screen.queryByRole('button', { name: /Approve All|Kirim Semua/i }),
    ).not.toBeInTheDocument();

    // Send per-request offer for Event B via M18 (no existing OPEN offer)
    const sendButtons = screen.getAllByRole('button', {
      name: /^Kirim Penawaran$/i,
    });
    expect(sendButtons.length).toBe(2); // B and C only

    fireEvent.click(sendButtons[0]!);

    const m18Dialog = await screen.findByRole('dialog');
    expect(
      within(m18Dialog).getByText(/Alternatif tersedia \(belum terkonfirmasi\)/i),
    ).toBeInTheDocument();
    const offerBadge = within(m18Dialog)
      .getByText(/Alternatif tersedia \(belum terkonfirmasi\)/i)
      .closest('.status-badge');
    expect(offerBadge).toHaveAttribute('data-tone', 'offer');

    fireEvent.change(
      within(m18Dialog).getByLabelText(/Pesan publik untuk pemohon/i),
      { target: { value: 'Tersedia slot Auditorium Utama di jam yang sama.' } },
    );

    fireEvent.click(
      within(m18Dialog).getByRole('button', { name: /^Kirim Penawaran$/i }),
    );

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    // Verify DB: offer is OPEN and booking was NOT auto-confirmed
    const snap = getDbSnapshot();
    const appB = snap.applications.find((a) => a.id === 'app-gsg-b')!;
    expect(appB.booking_status).toBe('PENDING');
    const createdOffer = snap.offers.find(
      (o) => o.application_id === 'app-gsg-b' && o.status === 'OPEN',
    );
    expect(createdOffer).toBeDefined();
    expect(createdOffer?.note_public).toContain('Auditorium Utama');
    expect(document.body.textContent).not.toMatch(PRD_MARKER_REGEX);
  }, 10_000);

  it('requires explicit confirmation in M18 when replacing an existing OPEN offer', async () => {
    const conflicts = await api.admin.listConflicts({});
    const gsgGroup = conflicts.items.find((g) => g.room_id === 'room-gsg-utama')!;

    // Seed an active OPEN offer on Event B directly
    await api.admin.createOffer({
      application_id: 'app-gsg-b',
      options: [
        {
          room_id: 'room-aud-utama',
          start_iso: gsgGroup.window_start_iso,
          end_iso: gsgGroup.window_end_iso,
        },
      ],
      note_public: 'Penawaran pertama.',
    });

    mockPathname = `/admin/logas/konflik/${gsgGroup.id}`;
    mockParams = { id: gsgGroup.id };

    renderWithAdminProviders(<LogasConflictDetailPage />);

    expect(
      await screen.findByRole('heading', {
        name: /Konflik Jadwal: Aula Utama GSG/i,
      }),
    ).toBeInTheDocument();

    // Open M33 -> M18 for Event B (which has an OPEN offer)
    fireEvent.click(
      screen.getByRole('button', { name: /^Alternatif Manual$/i }),
    );
    const m33 = await screen.findByRole('dialog');
    fireEvent.change(
      within(m33).getByLabelText(/Pengajuan yang dipulihkan/i),
      { target: { value: 'app-gsg-b' } },
    );
    fireEvent.change(
      within(m33).getByLabelText(/Ruangan kandidat tujuan/i),
      { target: { value: 'room-aud-utama' } },
    );
    fireEvent.click(
      within(m33).getByRole('button', { name: /^Validasi Kandidat$/i }),
    );

    await waitFor(() => {
      expect(
        within(screen.getByRole('dialog')).getByText(
          /Pengajuan ini sudah memiliki penawaran alternatif aktif/i,
        ),
      ).toBeInTheDocument();
    });

    const m18ReplaceDialog = screen.getByRole('dialog');

    // Regression: switching expiry preset to 'custom' always renders a valid snapped 30-min slot across 24h (00:00–23:30)
    fireEvent.change(
      within(m18ReplaceDialog).getByLabelText(/Masa berlaku penawaran \(WIB\)/i),
      { target: { value: 'custom' } },
    );
    const customTimeSelect = within(m18ReplaceDialog).getByLabelText(
      /Jam \(WIB\)/i,
    ) as HTMLSelectElement;
    expect(customTimeSelect.value).toMatch(/^\d{2}:(00|30)$/);
    const optionValues = Array.from(customTimeSelect.options).map(
      (opt) => opt.value,
    );
    expect(optionValues).toContain(customTimeSelect.value);
    expect(optionValues).toContain('00:00');
    expect(optionValues).toContain('23:30');

    // Attempting submit without checking confirmation shows inline error
    fireEvent.click(
      within(m18ReplaceDialog).getByRole('button', {
        name: /^Kirim Penawaran$/i,
      }),
    );
    expect(
      await within(m18ReplaceDialog).findByText(
        /Konfirmasikan penggantian penawaran aktif sebelumnya/i,
      ),
    ).toBeInTheDocument();

    fireEvent.click(
      within(m18ReplaceDialog).getByRole('checkbox', {
        name: /menggantikan dan membatalkan penawaran aktif sebelumnya/i,
      }),
    );
    fireEvent.click(
      within(m18ReplaceDialog).getByRole('button', {
        name: /^Kirim Penawaran$/i,
      }),
    );

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    const afterReplaceSnap = getDbSnapshot();
    const bOffers = afterReplaceSnap.offers.filter(
      (o) => o.application_id === 'app-gsg-b',
    );
    expect(bOffers.filter((o) => o.status === 'OPEN')).toHaveLength(1);
    const invalidatedSeeded = bOffers.find(
      (o) => o.note_public === 'Penawaran pertama.',
    );
    expect(invalidatedSeeded?.status).toBe('INVALIDATED');
  });
});

describe('M33 ManualAlternativeModal -> M18 non-stacking swap & inline infeasibility', () => {
  it('rejects infeasible capacity/fixed-overlap inline and swaps cleanly to M18 on feasible candidate without stacking', async () => {
    const conflicts = await api.admin.listConflicts({});
    const gsgGroup = conflicts.items.find((g) => g.room_id === 'room-gsg-utama')!;

    mockPathname = `/admin/logas/konflik/${gsgGroup.id}`;
    mockParams = { id: gsgGroup.id };

    renderWithAdminProviders(<LogasConflictDetailPage />);

    expect(
      await screen.findByRole('heading', {
        name: /Konflik Jadwal: Aula Utama GSG/i,
      }),
    ).toBeInTheDocument();

    // Open M33 ManualAlternativeModal
    fireEvent.click(
      screen.getByRole('button', { name: /^Alternatif Manual$/i }),
    );

    const m33Dialog = await screen.findByRole('dialog');

    // Select Event D (480 participants) and target Ruang Rapat GSG (40 capacity) -> infeasible inline
    fireEvent.change(
      within(m33Dialog).getByLabelText(/Pengajuan yang dipulihkan/i),
      { target: { value: 'app-gsg-d' } },
    );
    fireEvent.change(
      within(m33Dialog).getByLabelText(/Ruangan kandidat tujuan/i),
      { target: { value: 'room-gsg-rapat' } },
    );

    fireEvent.click(
      within(m33Dialog).getByRole('button', { name: /^Validasi Kandidat$/i }),
    );

    expect(
      await within(m33Dialog).findByText(
        /Kandidat tidak memenuhi syarat ketersediaan/i,
      ),
    ).toBeInTheDocument();
    expect(
      within(m33Dialog).getByText(/kapasitas ruangan/i),
    ).toBeInTheDocument();

    // Now select Event B (220 participants) and Auditorium Utama (300 capacity) -> feasible & swaps to M18
    fireEvent.change(
      within(m33Dialog).getByLabelText(/Pengajuan yang dipulihkan/i),
      { target: { value: 'app-gsg-b' } },
    );
    fireEvent.change(
      within(m33Dialog).getByLabelText(/Ruangan kandidat tujuan/i),
      { target: { value: 'room-aud-utama' } },
    );

    fireEvent.click(
      within(m33Dialog).getByRole('button', { name: /^Validasi Kandidat$/i }),
    );

    // Non-stacking swap: strictly ONE dialog in DOM, now SendOfferModal (M18)
    await waitFor(() => {
      const dialogs = screen.getAllByRole('dialog');
      expect(dialogs).toHaveLength(1);
      expect(
        within(dialogs[0]!).getByRole('heading', {
          name: /Kirim penawaran alternatif/i,
        }),
      ).toBeInTheDocument();
    });

    const m18Dialog = screen.getByRole('dialog');
    expect(
      within(m18Dialog).getAllByText(/AR-2026-0202/).length,
    ).toBeGreaterThan(0);
    expect(
      within(m18Dialog).getAllByText(/Auditorium Utama/i).length,
    ).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(PRD_MARKER_REGEX);
  });
});

describe('Optimizer NO_SOLUTION / UNKNOWN honest disclosure & 409 STALE_VERSION -> M20', () => {
  it('displays honest limitation without fake percentages when optimizer_unknown fault is active', async () => {
    const conflicts = await api.admin.listConflicts({});
    const gsgGroup = conflicts.items.find((g) => g.room_id === 'room-gsg-utama')!;

    mockPathname = `/admin/logas/konflik/${gsgGroup.id}`;
    mockParams = { id: gsgGroup.id };

    window.__alurRuangQA?.setFault('optimizer_unknown');

    renderWithAdminProviders(<LogasConflictDetailPage />);

    expect(
      await screen.findByRole('heading', {
        name: /Konflik Jadwal: Aula Utama GSG/i,
      }),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: /^Jalankan Optimasi$/i }),
    );
    const m32 = await screen.findByRole('dialog');
    fireEvent.click(
      within(m32).getByRole('button', { name: /^Jalankan Optimasi$/i }),
    );

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    expect(
      await screen.findByText(
        /Status solusi tidak pasti \(batas pencarian tercapai\)/i,
        {},
        { timeout: 3500 },
      ),
    ).toBeInTheDocument();

    // Must expose manual alternative CTA and contain zero fake percentage claims
    expect(
      screen.getAllByRole('button', { name: /^Alternatif Manual$/i }).length,
    ).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(/\d+%/);
    expect(document.body.textContent).not.toMatch(PRD_MARKER_REGEX);
  });

  it('replaces M18 with M20 StaleConflictModal on 409 STALE_VERSION and reloads fresh conflict state', async () => {
    const conflicts = await api.admin.listConflicts({});
    const gsgGroup = conflicts.items.find((g) => g.room_id === 'room-gsg-utama')!;

    mockPathname = `/admin/logas/konflik/${gsgGroup.id}`;
    mockParams = { id: gsgGroup.id };

    renderWithAdminProviders(<LogasConflictDetailPage />);

    expect(
      await screen.findByRole('heading', {
        name: /Konflik Jadwal: Aula Utama GSG/i,
      }),
    ).toBeInTheDocument();

    // Run optimizer to get SUCCEEDED results
    fireEvent.click(
      screen.getByRole('button', { name: /^Jalankan Optimasi$/i }),
    );
    const m32 = await screen.findByRole('dialog');
    fireEvent.click(
      within(m32).getByRole('button', { name: /^Jalankan Optimasi$/i }),
    );

    expect(
      await screen.findByText(/Rekomendasi Alokasi Alternatif/i, {}, { timeout: 3500 }),
    ).toBeInTheDocument();

    // Open M18 for Event B
    const sendButtons = screen.getAllByRole('button', {
      name: /^Kirim Penawaran$/i,
    });
    fireEvent.click(sendButtons[0]!);

    const m18Dialog = await screen.findByRole('dialog');
    expect(
      within(m18Dialog).getByRole('heading', {
        name: /Kirim penawaran alternatif/i,
      }),
    ).toBeInTheDocument();

    // Simulate concurrent modification bumping conflict group version in DB
    const gsgDate = extractWibDateAndTime(gsgGroup.window_start_iso)!.date;
    await act(async () => {
      mutateDb((draft) => {
        draft.calendarEntries.push({
          id: 'blk-concurrent-stale',
          room_id: 'room-gsg-utama',
          room_name: 'Aula Utama GSG',
          building_id: 'bld-gsg',
          owner_unit_id: 'unit-logas',
          source_type: 'BLOCK',
          start_iso: `${gsgDate}T13:00:00+07:00`,
          end_iso: `${gsgDate}T14:00:00+07:00`,
          status: 'ACTIVE_BLOCK',
          block_category: 'MAINTENANCE',
          reason_internal: 'Pemeliharaan mendadak',
          created_by_label: 'Dedi Kurniawan',
          version: 1,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });
        recalculateConflicts(draft);
      });
    });

    // Submit M18 -> 409 STALE_VERSION triggers M20 StaleConflictModal cleanly
    fireEvent.click(
      within(m18Dialog).getByRole('button', { name: /^Kirim Penawaran$/i }),
    );

    await waitFor(() => {
      const dialogs = screen.getAllByRole('dialog');
      expect(dialogs).toHaveLength(1);
      expect(
        within(dialogs[0]!).getByRole('heading', {
          name: /Data konflik atau jadwal telah berubah/i,
        }),
      ).toBeInTheDocument();
    });

    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: /Muat Data Terbaru/i,
      }),
    );

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    // Workspace reflects stale banner after reload
    expect(
      await screen.findByText(/Hasil optimasi tidak lagi mutakhir/i),
    ).toBeInTheDocument();
  });
});

describe('F10 / F11 Fakultas scope isolation', () => {
  it('scopes F10 and F11 strictly to assigned Faculty rooms and blocks cross-unit access', async () => {
    await loginAs(SEED_CREDENTIALS.facultyFif);

    mockPathname = '/admin/fakultas/konflik';
    renderWithAdminProviders(<FacultyConflictsPage />);

    const labMatches = await screen.findAllByText(/Lab Multimedia FIF/i);
    expect(labMatches.length).toBeGreaterThan(0);

    // Public GSG and FEB rooms must NEVER appear in FIF conflict list
    const listText = document.body.textContent ?? '';
    expect(listText).not.toMatch(/Aula Utama GSG/i);
    expect(listText).not.toMatch(/Aula Mini FEB/i);
    expect(listText).not.toMatch(PRD_MARKER_REGEX);

    const fifConflicts = await api.admin.listConflicts({});
    const fifGroup = fifConflicts.items.find((g) => g.room_id === 'room-fif-lab');
    expect(fifGroup).toBeDefined();

    // Open F11 for FIF conflict
    cleanup();
    mockPathname = `/admin/fakultas/konflik/${fifGroup!.id}`;
    mockParams = { id: fifGroup!.id };

    renderWithAdminProviders(<FacultyConflictDetailPage />);

    expect(
      await screen.findByRole('heading', {
        name: /Konflik Jadwal: Lab Multimedia FIF/i,
      }),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/AR-2026-0302/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/AR-2026-0303/).length).toBeGreaterThan(0);
    expect(
      screen.queryByTestId('anonymous-prestage2-row'),
    ).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(PRD_MARKER_REGEX);

    // Cross-scope GSG conflict must be rejected cleanly with error state
    cleanup();
    await loginAs(SEED_CREDENTIALS.logasCoordinator);
    const logasConflicts = await api.admin.listConflicts({});
    const gsgGroup = logasConflicts.items.find(
      (g) => g.room_id === 'room-gsg-utama',
    )!;
    await loginAs(SEED_CREDENTIALS.facultyFif);

    mockPathname = `/admin/fakultas/konflik/${gsgGroup.id}`;
    mockParams = { id: gsgGroup.id };
    renderWithAdminProviders(<FacultyConflictDetailPage />);

    expect(
      await screen.findByText(/Kelompok konflik tidak dapat dibuka/i),
    ).toBeInTheDocument();
  });

  it('persists exact custom WIB expires_at timestamp from SendOfferModal', async () => {
    await loginAs(SEED_CREDENTIALS.logasCoordinator);
    const conflicts = await api.admin.listConflicts({});
    const gsgGroup = conflicts.items.find((g) => g.room_id === 'room-gsg-utama')!;

    mockPathname = `/admin/logas/konflik/${gsgGroup.id}`;
    mockParams = { id: gsgGroup.id };

    renderWithAdminProviders(<LogasConflictDetailPage />);

    expect(
      await screen.findByRole('heading', {
        name: /Konflik Jadwal: Aula Utama GSG/i,
      }),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: /^Alternatif Manual$/i }),
    );
    const m33 = await screen.findByRole('dialog');
    fireEvent.change(
      within(m33).getByLabelText(/Pengajuan yang dipulihkan/i),
      { target: { value: 'app-gsg-b' } },
    );
    fireEvent.change(
      within(m33).getByLabelText(/Ruangan kandidat tujuan/i),
      { target: { value: 'room-aud-utama' } },
    );
    fireEvent.click(
      within(m33).getByRole('button', { name: /^Validasi Kandidat$/i }),
    );

    await waitFor(() => {
      expect(
        within(screen.getByRole('dialog')).getByRole('heading', {
          name: /Kirim penawaran alternatif/i,
        }),
      ).toBeInTheDocument();
    });

    const m18 = screen.getByRole('dialog');
    fireEvent.change(
      within(m18).getByLabelText(/Masa berlaku penawaran \(WIB\)/i),
      { target: { value: 'custom' } },
    );

    const futureDate = extractWibDateAndTime(
      new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString(),
    )!.date;
    const expectedIso = toWibIso(futureDate, '14:30');

    fireEvent.change(within(m18).getByLabelText(/^Tanggal$/i), {
      target: { value: futureDate },
    });
    fireEvent.change(within(m18).getByLabelText(/Jam \(WIB\)/i), {
      target: { value: '14:30' },
    });
    fireEvent.click(
      within(m18).getByRole('checkbox', {
        name: /menggantikan dan membatalkan penawaran aktif sebelumnya/i,
      }),
    );
    fireEvent.click(
      within(m18).getByRole('button', { name: /^Kirim Penawaran$/i }),
    );

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    const openOffer = getDbSnapshot().offers.find(
      (o) => o.application_id === 'app-gsg-b' && o.status === 'OPEN',
    );
    expect(openOffer).toBeDefined();
    expect(openOffer?.expires_at).toBe(expectedIso);
  });
});
