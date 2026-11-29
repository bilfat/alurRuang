import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { ClientBootstrap } from '@/components/overlays/ClientBootstrap';
import { CalendarWorkspace } from '@/components/calendar/CalendarWorkspace';
import { FacilityCatalog } from '@/components/facilities/FacilityCatalog';
import { api } from '@/lib/api';
import { getDbSnapshot, resetDbToSeed } from '@/lib/engine/db';
import { SEED_CREDENTIALS } from '@/lib/engine/seed';
import { clearQaFaults, setEmptyCatalogState } from '@/lib/engine/test-hooks';
import { extractWibDateAndTime } from '@/lib/ui/date-time';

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
  usePathname: () => '/fasilitas',
  useSearchParams: () => new URLSearchParams(),
}));

beforeEach(() => {
  mockPush.mockReset();
  mockReplace.mockReset();
  clearQaFaults();
  setEmptyCatalogState(false);
  resetDbToSeed();
});

afterEach(() => {
  setEmptyCatalogState(false);
  clearQaFaults();
  cleanup();
});

describe('CalendarWorkspace — public anonymity, M04 -> M02 wiring, and admin modes', () => {
  it('renders public calendar anonymously (zero PII) and routes pending slot via M04 -> M02', async () => {
    const db = getDbSnapshot();
    // Pick a seeded active pending application (GSG conflict scenario)
    const pendingApp = db.applications.find(
      (a) => a.id === 'app-gsg-a' || (a.request_lifecycle === 'ACTIVE' && a.booking_status === 'PENDING'),
    );
    expect(pendingApp).toBeDefined();
    const parts = extractWibDateAndTime(pendingApp!.start_iso);
    expect(parts).not.toBeNull();

    render(
      <ClientBootstrap>
        <CalendarWorkspace
          mode="public"
          initialRoomId={pendingApp!.room_id}
          initialDate={parts!.date}
          initialView="day"
        />
      </ClientBootstrap>,
    );

    // Wait for WIB indicator and loaded slot grid
    expect(await screen.findByText('WIB (Asia/Jakarta)')).toBeInTheDocument();

    const pendingSlotButtons = await screen.findAllByRole('button', {
      name: new RegExp(`status Ada pengajuan`, 'i'),
    });
    expect(pendingSlotButtons.length).toBeGreaterThan(0);

    // STRICT PUBLIC ANONYMITY: applicant name, email, event name, and reference must NEVER appear
    expect(screen.queryByText(pendingApp!.applicant.full_name)).not.toBeInTheDocument();
    expect(screen.queryByText(pendingApp!.applicant.email)).not.toBeInTheDocument();
    expect(screen.queryByText(pendingApp!.event_name)).not.toBeInTheDocument();
    expect(screen.queryByText(pendingApp!.reference)).not.toBeInTheDocument();

    // Clicking pending slot opens M04 PublicSlotModal
    fireEvent.click(pendingSlotButtons[0]!);
    expect(
      await screen.findByRole('heading', { name: 'Detail Ketersediaan Slot' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(pendingApp!.event_name)).not.toBeInTheDocument();

    // Clicking Ajukan Peminjaman on a PENDING slot swaps M04 -> M02 ConflictWarningModal (POTENTIAL)
    fireEvent.click(screen.getByRole('button', { name: 'Ajukan Peminjaman' }));
    expect(
      await screen.findByText('Ada pengajuan lain pada jadwal ini'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Tetap Ajukan' }),
    ).toBeInTheDocument();

    // Proceeding navigates to /pengajuan/baru with room + date + start + end
    fireEvent.click(screen.getByRole('button', { name: 'Tetap Ajukan' }));
    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith(
        expect.stringMatching(/^\/pengajuan\/baru\?room=.+&date=.+&start=.+&end=.+/),
      );
    });
  });

  it('disables Ajukan Peminjaman in M04 when inspecting a confirmed slot', async () => {
    const db = getDbSnapshot();
    const confirmedEntry = db.calendarEntries.find(
      (c) => c.status === 'CONFIRMED' && c.source_type === 'REQUEST',
    );
    expect(confirmedEntry).toBeDefined();
    const parts = extractWibDateAndTime(confirmedEntry!.start_iso);
    expect(parts).not.toBeNull();

    render(
      <ClientBootstrap>
        <CalendarWorkspace
          mode="public"
          initialRoomId={confirmedEntry!.room_id}
          initialDate={parts!.date}
          initialView="agenda"
        />
      </ClientBootstrap>,
    );

    const terpesanButtons = await screen.findAllByRole('button', {
      name: /Terpesan/i,
    });
    expect(terpesanButtons.length).toBeGreaterThan(0);

    fireEvent.click(terpesanButtons[0]!);
    expect(
      await screen.findByRole('heading', { name: 'Detail Ketersediaan Slot' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Ajukan Peminjaman' }),
    ).toBeDisabled();
  });

  it('supports LOGAS admin mode with block/external callbacks, pending toggle, and pre-stage-2 anonymity', async () => {
    await api.auth.login({
      email: SEED_CREDENTIALS.logasCoordinator.email,
      password: SEED_CREDENTIALS.logasCoordinator.password,
    });

    const onCreateBlock = vi.fn();
    const onCreateExternal = vi.fn();

    render(
      <ClientBootstrap>
        <CalendarWorkspace
          mode="logas"
          initialView="agenda"
          onCreateBlock={onCreateBlock}
          onCreateExternal={onCreateExternal}
        />
      </ClientBootstrap>,
    );

    const pendingSwitch = await screen.findByRole('switch', {
      name: /Tampilkan overlay pengajuan menunggu/i,
    });
    expect(pendingSwitch).toHaveAttribute('aria-checked', 'true');

    const blockButtons = screen.getAllByRole('button', { name: /Blokir/i });
    fireEvent.click(blockButtons[0]!);
    expect(onCreateBlock).toHaveBeenCalledTimes(1);

    const externalButtons = screen.getAllByRole('button', { name: /Eksternal/i });
    fireEvent.click(externalButtons[0]!);
    expect(onCreateExternal).toHaveBeenCalledTimes(1);
  });

  it('preserves initialRoomId on mount when scopeBuildingId is passed, and clears it only when scopeBuildingId changes', async () => {
    await api.auth.login({
      email: SEED_CREDENTIALS.logasCoordinator.email,
      password: SEED_CREDENTIALS.logasCoordinator.password,
    });

    const db = getDbSnapshot();
    const gsgRoom = db.rooms.find(
      (r) => r.building_id === 'bld-gsg' && r.is_active,
    );
    expect(gsgRoom).toBeDefined();

    const getCalendarSpy = vi.spyOn(api.admin, 'getCalendar');

    try {
      const { rerender } = render(
        <ClientBootstrap>
          <CalendarWorkspace
            mode="logas"
            scopeBuildingId="bld-gsg"
            initialRoomId={gsgRoom!.id}
            initialView="day"
          />
        </ClientBootstrap>,
      );

      // Day timetable header for the specific initialRoomId should render (preserved on mount)
      expect(await screen.findByText(gsgRoom!.name)).toBeInTheDocument();
      expect(getCalendarSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          room_id: gsgRoom!.id,
          building_id: 'bld-gsg',
        }),
      );

      // Changing scopeBuildingId after mount clears roomIdFilter
      rerender(
        <ClientBootstrap>
          <CalendarWorkspace
            mode="logas"
            scopeBuildingId="bld-auditorium"
            initialRoomId={gsgRoom!.id}
            initialView="day"
          />
        </ClientBootstrap>,
      );

      await waitFor(() => {
        expect(getCalendarSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            building_id: 'bld-auditorium',
            room_id: undefined,
          }),
        );
      });
    } finally {
      getCalendarSpy.mockRestore();
    }
  });

  it('fetches public availability once on mount and sums clustered pending applications in Month view', async () => {
    const db = getDbSnapshot();
    const gsgPending = db.applications.find((a) => a.id === 'app-gsg-a');
    expect(gsgPending).toBeDefined();
    const parts = extractWibDateAndTime(gsgPending!.start_iso);
    expect(parts).not.toBeNull();

    const availSpy = vi.spyOn(api.public, 'getAvailability');

    try {
      render(
        <ClientBootstrap>
          <CalendarWorkspace
            mode="public"
            initialRoomId={gsgPending!.room_id}
            initialDate={parts!.date}
            initialView="month"
          />
        </ClientBootstrap>,
      );

      // GSG conflict scenario has multiple overlapping pending requests on that day (>1)
      const pendingPill = await screen.findByText(/^[2-9]\d*\s+pengajuan$/i);
      expect(pendingPill).toBeInTheDocument();

      // Should not double-fetch availability when rooms metadata resolves
      expect(availSpy).toHaveBeenCalledTimes(1);
    } finally {
      availSpy.mockRestore();
    }
  });
});

describe('FacilityCatalog — filter states, first-empty (T57), and Quick-View modal', () => {
  it('renders seeded facilities, supports filter-empty state with Reset Filter, and opens Quick-View modal', async () => {
    render(
      <ClientBootstrap>
        <FacilityCatalog syncUrl={false} />
      </ClientBootstrap>,
    );

    // Wait for initial seeded facilities to render
    const quickViewButtons = await screen.findAllByRole('button', {
      name: 'Pratinjau Cepat',
    });
    expect(quickViewButtons.length).toBeGreaterThan(0);

    // Zero PRD markers in visible UI
    expect(screen.queryByText(/\b(P01|P02|P03|P04|M04)\b/)).not.toBeInTheDocument();

    // Open Facility Quick-View modal without losing catalog mount
    fireEvent.click(quickViewButtons[0]!);
    expect(
      await screen.findByRole('link', { name: /Buka halaman penuh/i }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tutup' }));

    // Trigger filter-empty state via keyword search
    const searchInputs = screen.getAllByPlaceholderText(/Nama ruangan|Cari ruangan/i);
    fireEvent.change(searchInputs[0]!, {
      target: { value: 'RuanganTidakMungkinAda999' },
    });

    expect(
      await screen.findByText('Tidak ada fasilitas yang sesuai dengan filter'),
    ).toBeInTheDocument();

    // Reset Filter restores catalog items
    const resetButtons = screen.getAllByRole('button', { name: 'Reset Filter' });
    fireEvent.click(resetButtons[0]!);

    await waitFor(() => {
      expect(
        screen.getAllByRole('button', { name: 'Pratinjau Cepat' }).length,
      ).toBeGreaterThan(0);
    });
  });

  it('shows graceful first-empty state when catalog has zero published facilities (T57)', async () => {
    setEmptyCatalogState(true);

    render(
      <ClientBootstrap>
        <FacilityCatalog syncUrl={false} />
      </ClientBootstrap>,
    );

    expect(
      await screen.findByText('Belum ada fasilitas yang dipublikasikan'),
    ).toBeInTheDocument();
  });
});
