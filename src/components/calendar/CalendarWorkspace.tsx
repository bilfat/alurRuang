'use client';

// Reusable CalendarWorkspace supporting Public (P04) and Admin operational modes (D04, L04, F04).
// Explicit WIB (Asia/Jakarta), 30-min increments, Day/Week/Month/Agenda views,
// zero drag-only actions, strict public anonymity, and reactive DB sync.
// PRD Ref: P04, D04, L04, F04, M04; Design Ref: §4.1, §8.4, §9, §10

import * as React from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  Ban,
  Building2,
  Calendar as CalendarIcon,
  CalendarCheck,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Globe,
  List,
  Lock,
  Plus,
  SlidersHorizontal,
  TriangleAlert,
} from 'lucide-react';
import {
  api,
  fetchAllPages,
  isApiError,
  type PublicAvailabilityEntry,
  type PublicFacilityItem,
} from '@/lib/api';
import { subscribeDb } from '@/lib/engine/db';
import {
  extractWibDateAndTime,
  formatWibDate,
  formatWibInterval,
  formatWibTime,
  intervalsOverlap,
  isPastEndTime,
  toWibIso,
} from '@/lib/ui/date-time';
import { PanelPresence } from '@/components/motion/content-transition';
import { useOverlay } from '@/components/overlays/OverlayContext';
import type { PublicSlotState } from '@/components/overlays/registry';
import { MobileFilterDrawer } from '@/components/shell/MobileFilterDrawer';
import {
  Button,
  EmptyState,
  ErrorState,
  Select,
  Skeleton,
  Switch,
  ToneBadge,
} from '@/components/ui';
import type {
  Building,
  CalendarEntry,
  FacilityType,
  OpeningHourWindow,
  Room,
} from '@/types/domain';

export type CalendarWorkspaceMode = 'public' | 'ditmawa' | 'logas' | 'faculty';
export type CalendarViewType = 'day' | 'week' | 'month' | 'agenda';

export interface CalendarSlotSelection {
  roomId: string;
  roomName: string;
  roomSlug: string;
  buildingId: string;
  buildingName: string;
  facilityType: FacilityType;
  date: string; // YYYY-MM-DD WIB
  startTime: string; // HH:mm WIB
  endTime: string; // HH:mm WIB
  startIso: string;
  endIso: string;
  state: PublicSlotState;
  pendingCount: number;
  publicLabel?: string;
}

export interface AdminPendingCalendarItem {
  id: string;
  room_id: string;
  room_name: string;
  start_iso: string;
  end_iso: string;
  anonymous_only: boolean;
  pending_count: number;
  application_id?: string;
  application_ref?: string;
  event_name?: string;
}

export interface CalendarEventSelection {
  kind: 'entry' | 'pending' | 'public';
  entry?: CalendarEntry;
  pendingItem?: AdminPendingCalendarItem;
  publicEntry?: PublicAvailabilityEntry;
}

export interface CalendarWorkspaceProps {
  mode: CalendarWorkspaceMode;
  scopeBuildingId?: string;
  scopeFacultyId?: string;
  initialRoomId?: string;
  initialBuildingId?: string;
  initialFacilityType?: FacilityType;
  initialDate?: string; // YYYY-MM-DD WIB
  initialView?: CalendarViewType;
  syncUrl?: boolean;
  onCreateBlock?: (prefill?: {
    roomId?: string;
    date?: string;
    startTime?: string;
    endTime?: string;
  }) => void;
  onCreateExternal?: (prefill?: {
    roomId?: string;
    date?: string;
    startTime?: string;
    endTime?: string;
  }) => void;
  onSlotSelect?: (slot: CalendarSlotSelection) => void;
  onEventSelect?: (selection: CalendarEventSelection) => void;
  className?: string;
}

// --- Pure WIB date & 30-min slot utilities ---

const ID_WEEKDAYS_SHORT = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'] as const;
const ID_MONTHS_LONG = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const;

interface HalfHourSlot {
  start: string; // HH:mm
  end: string; // HH:mm
  label: string; // HH.mm
}

const HALF_HOUR_SLOTS: HalfHourSlot[] = Array.from({ length: 28 }, (_, idx) => {
  const startMin = 7 * 60 + idx * 30; // 07:00 .. 20:30
  const endMin = startMin + 30;
  const sH = String(Math.floor(startMin / 60)).padStart(2, '0');
  const sM = String(startMin % 60).padStart(2, '0');
  const eH = String(Math.floor(endMin / 60)).padStart(2, '0');
  const eM = String(endMin % 60).padStart(2, '0');
  return {
    start: `${sH}:${sM}`,
    end: `${eH}:${eM}`,
    label: `${sH}.${sM}`,
  };
});

function getTodayWibYmd(): string {
  return extractWibDateAndTime(new Date().toISOString())?.date ?? '2026-12-01';
}

function isValidYmd(value: string | null | undefined): value is string {
  return Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value));
}

function addDaysWib(ymd: string, deltaDays: number): string {
  const ms = Date.parse(`${ymd}T12:00:00+07:00`) + deltaDays * 86_400_000;
  return extractWibDateAndTime(new Date(ms).toISOString())?.date ?? ymd;
}

function getWibDayOfWeek(ymd: string): OpeningHourWindow['day_of_week'] {
  const d = new Date(`${ymd}T12:00:00+07:00`);
  return d.getUTCDay() as OpeningHourWindow['day_of_week'];
}

function getMondayOfWeekWib(ymd: string): string {
  const dow = getWibDayOfWeek(ymd);
  const diff = dow === 0 ? -6 : 1 - dow;
  return addDaysWib(ymd, diff);
}

function getMonthRangeWib(ymd: string): {
  year: number;
  month: number; // 1..12
  firstDayYmd: string;
  lastDayYmd: string;
  gridDays: string[];
} {
  const [yStr, mStr] = ymd.split('-');
  const year = Number(yStr) || 2026;
  const month = Number(mStr) || 1;
  const mm = String(month).padStart(2, '0');
  const firstDayYmd = `${year}-${mm}-01`;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const lastDayYmd = `${year}-${mm}-${String(daysInMonth).padStart(2, '0')}`;

  const gridStart = getMondayOfWeekWib(firstDayYmd);
  const gridDays: string[] = [];
  for (let i = 0; i < 42; i += 1) {
    const day = addDaysWib(gridStart, i);
    gridDays.push(day);
    if (i >= 27 && day >= lastDayYmd && (i + 1) % 7 === 0) {
      break;
    }
  }
  return { year, month, firstDayYmd, lastDayYmd, gridDays };
}

function shiftMonthWib(ymd: string, deltaMonths: number): string {
  const [yStr, mStr] = ymd.split('-');
  const year = Number(yStr) || 2026;
  const month = Number(mStr) || 1;
  const d = new Date(Date.UTC(year, month - 1 + deltaMonths, 1));
  const nextY = d.getUTCFullYear();
  const nextM = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${nextY}-${nextM}-01`;
}

// Unified internal representation for rendering across Day/Week/Month/Agenda
interface NormalizedCalendarItem {
  id: string;
  roomId: string;
  roomName: string;
  startIso: string;
  endIso: string;
  kind: 'CONFIRMED' | 'EXTERNAL' | 'BLOCKED' | 'PENDING';
  label: string;
  sublabel?: string;
  pendingCount: number;
  anonymousOnly: boolean;
  rawEntry?: CalendarEntry;
  rawPending?: AdminPendingCalendarItem;
  rawPublic?: PublicAvailabilityEntry;
}

interface ScopedRoomInfo {
  id: string;
  slug: string;
  name: string;
  buildingId: string;
  buildingName: string;
  facilityType: FacilityType;
  openingHours?: OpeningHourWindow[];
  bufferMinutes: number;
}

export function CalendarWorkspace({
  mode,
  scopeBuildingId,
  scopeFacultyId,
  initialRoomId,
  initialBuildingId,
  initialFacilityType,
  initialDate,
  initialView,
  syncUrl = false,
  onCreateBlock,
  onCreateExternal,
  onSlotSelect,
  onEventSelect,
  className = '',
}: CalendarWorkspaceProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { openOverlay } = useOverlay();

  const isPublicMode = mode === 'public';

  // Parse initial state from URL (if syncUrl) or props
  const [facilityTypeFilter, setFacilityTypeFilter] = React.useState<
    '' | FacilityType
  >(() => {
    if (syncUrl) {
      const t = searchParams.get('type');
      if (t === 'PUBLIC' || t === 'FACULTY') return t;
    }
    return initialFacilityType ?? '';
  });

  const [buildingIdFilter, setBuildingIdFilter] = React.useState<string>(() => {
    if (scopeBuildingId) return scopeBuildingId;
    if (syncUrl) {
      const b = searchParams.get('building');
      if (b) return b;
    }
    return initialBuildingId ?? '';
  });

  const [roomIdFilter, setRoomIdFilter] = React.useState<string>(() => {
    if (syncUrl) {
      const r = searchParams.get('room');
      if (r) return r;
    }
    return initialRoomId ?? '';
  });

  const hasExplicitInitialDate =
    (syncUrl && isValidYmd(searchParams.get('date'))) || isValidYmd(initialDate);

  const [anchorDate, setAnchorDate] = React.useState<string>(() => {
    if (syncUrl) {
      const d = searchParams.get('date');
      if (isValidYmd(d)) return d;
    }
    return isValidYmd(initialDate) ? initialDate : '2026-12-01';
  });

  const [todayYmd, setTodayYmd] = React.useState('');

  React.useEffect(() => {
    const today = getTodayWibYmd();
    setTodayYmd(today);
    if (!hasExplicitInitialDate) {
      setAnchorDate(today);
    }
  }, [hasExplicitInitialDate]);

  const [view, setView] = React.useState<CalendarViewType>(() => {
    if (syncUrl) {
      const v = searchParams.get('view');
      if (v === 'day' || v === 'week' || v === 'month' || v === 'agenda') {
        return v;
      }
    }
    if (initialView) return initialView;
    return 'week';
  });

  // Switch default to Day on small mobile screens if user did not specify an explicit view
  const didAdjustMobileDefaultRef = React.useRef(false);
  React.useEffect(() => {
    if (didAdjustMobileDefaultRef.current) return;
    didAdjustMobileDefaultRef.current = true;
    if (initialView) return;
    if (syncUrl && searchParams.get('view')) return;
    if (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(max-width: 767px)').matches
    ) {
      setView('day');
    }
  }, [initialView, syncUrl, searchParams]);

  const [showPendingOverlay, setShowPendingOverlay] = React.useState(true);
  const [mobileFilterOpen, setMobileFilterOpen] = React.useState(false);
  const [draftType, setDraftType] = React.useState<'' | FacilityType>(facilityTypeFilter);
  const [draftBuilding, setDraftBuilding] = React.useState(buildingIdFilter);
  const [draftRoom, setDraftRoom] = React.useState(roomIdFilter);

  // Sync external scopeBuildingId changes cleanly for Tasks 6–8 (only on change after mount)
  const prevScopeBuildingRef = React.useRef<string | undefined>(scopeBuildingId);
  React.useEffect(() => {
    if (prevScopeBuildingRef.current === scopeBuildingId) return;
    prevScopeBuildingRef.current = scopeBuildingId;
    if (scopeBuildingId !== undefined) {
      setBuildingIdFilter(scopeBuildingId);
      setRoomIdFilter('');
    }
  }, [scopeBuildingId]);

  // Reset room selection when external faculty scope actually changes after mount
  const prevScopeFacultyRef = React.useRef<string | undefined>(scopeFacultyId);
  React.useEffect(() => {
    if (prevScopeFacultyRef.current === scopeFacultyId) return;
    prevScopeFacultyRef.current = scopeFacultyId;
    if (scopeFacultyId !== undefined) {
      setBuildingIdFilter('');
      setRoomIdFilter('');
    }
  }, [scopeFacultyId]);

  // Catalog metadata (buildings & rooms)
  const [buildings, setBuildings] = React.useState<Building[]>([]);
  const [rooms, setRooms] = React.useState<ScopedRoomInfo[]>([]);
  const [metaLoading, setMetaLoading] = React.useState(true);

  // Calendar data (raw fetched items; client-side facilityTypeFilter applied in useMemo)
  const [rawItems, setRawItems] = React.useState<NormalizedCalendarItem[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [refreshTick, setRefreshTick] = React.useState(0);

  // Subscribe to DB mutations
  React.useEffect(() => {
    return subscribeDb(() => {
      setRefreshTick((t) => t + 1);
    });
  }, []);

  // Load buildings & rooms for selector controls
  React.useEffect(() => {
    let cancelled = false;
    setMetaLoading(true);

    if (isPublicMode) {
      Promise.all([
        api.public.listBuildings(),
        fetchAllPages((page, page_size) =>
          api.public.listFacilities({ page, page_size }),
        ),
      ])
        .then(([bldList, allFacilities]) => {
          if (cancelled) return;
          setBuildings(bldList);
          setRooms(
            allFacilities.map((f: PublicFacilityItem) => ({
              id: f.id,
              slug: f.slug,
              name: f.name,
              buildingId: f.building_id,
              buildingName: f.building.name,
              facilityType: f.facility_type,
              openingHours: f.policy.opening_hours,
              bufferMinutes: f.policy.buffer_minutes,
            })),
          );
        })
        .catch(() => {
          // Handled by main calendar load error state
        })
        .finally(() => {
          if (!cancelled) setMetaLoading(false);
        });
    } else {
      Promise.all([
        api.admin.listBuildings({
          unit_id: scopeFacultyId || undefined,
          status: 'active',
        }),
        api.admin.listRooms({
          building_id: scopeBuildingId || undefined,
          unit_id: scopeFacultyId || undefined,
          status: 'active',
        }),
      ])
        .then(([bldRes, roomRes]) => {
          if (cancelled) return;
          const bldMap = new Map(bldRes.items.map((b) => [b.id, b]));
          setBuildings(bldRes.items);
          setRooms(
            roomRes.items.map((r: Room) => ({
              id: r.id,
              slug: r.slug,
              name: r.name,
              buildingId: r.building_id,
              buildingName:
                r.building_name || bldMap.get(r.building_id)?.name || '',
              facilityType: r.facility_type,
              bufferMinutes: 0,
            })),
          );
        })
        .catch(() => {
          // Handled by main calendar load error state
        })
        .finally(() => {
          if (!cancelled) setMetaLoading(false);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [isPublicMode, scopeBuildingId, scopeFacultyId, refreshTick]);

  // Filtered buildings & rooms based on active filters
  const visibleBuildings = React.useMemo(() => {
    if (!isPublicMode || !facilityTypeFilter) return buildings;
    return buildings.filter((b) => b.facility_type === facilityTypeFilter);
  }, [buildings, isPublicMode, facilityTypeFilter]);

  const visibleRooms = React.useMemo(() => {
    return rooms.filter((r) => {
      if (isPublicMode && facilityTypeFilter && r.facilityType !== facilityTypeFilter) {
        return false;
      }
      if (buildingIdFilter && r.buildingId !== buildingIdFilter) {
        return false;
      }
      return true;
    });
  }, [rooms, isPublicMode, facilityTypeFilter, buildingIdFilter]);

  const selectedRoom = React.useMemo(
    () => rooms.find((r) => r.id === roomIdFilter) ?? null,
    [rooms, roomIdFilter],
  );

  // Sync non-sensitive URL query params when enabled
  const lastQueryRef = React.useRef(searchParams.toString());
  React.useEffect(() => {
    if (!syncUrl) return;
    const params = new URLSearchParams();
    if (isPublicMode && facilityTypeFilter) params.set('type', facilityTypeFilter);
    if (buildingIdFilter) params.set('building', buildingIdFilter);
    if (roomIdFilter) params.set('room', roomIdFilter);
    if (anchorDate) params.set('date', anchorDate);
    if (view) params.set('view', view);
    const nextQ = params.toString();
    if (nextQ !== lastQueryRef.current) {
      lastQueryRef.current = nextQ;
      router.replace(nextQ ? `${pathname}?${nextQ}` : pathname, {
        scroll: false,
      });
    }
  }, [
    syncUrl,
    isPublicMode,
    facilityTypeFilter,
    buildingIdFilter,
    roomIdFilter,
    anchorDate,
    view,
    pathname,
    router,
  ]);

  // Compute active date range [dateFrom, dateTo] in WIB based on view
  const dateRange = React.useMemo(() => {
    if (view === 'day') {
      return {
        startYmd: anchorDate,
        endYmd: anchorDate,
        days: [anchorDate],
        fromIso: `${anchorDate}T00:00:00+07:00`,
        toIso: `${anchorDate}T23:59:59+07:00`,
      };
    }
    if (view === 'week' || view === 'agenda') {
      const monday = getMondayOfWeekWib(anchorDate);
      const days = Array.from({ length: 7 }, (_, i) => addDaysWib(monday, i));
      const sunday = days[6]!;
      return {
        startYmd: monday,
        endYmd: sunday,
        days,
        fromIso: `${monday}T00:00:00+07:00`,
        toIso: `${sunday}T23:59:59+07:00`,
      };
    }
    const monthInfo = getMonthRangeWib(anchorDate);
    const firstGrid = monthInfo.gridDays[0] ?? monthInfo.firstDayYmd;
    const lastGrid =
      monthInfo.gridDays[monthInfo.gridDays.length - 1] ?? monthInfo.lastDayYmd;
    return {
      startYmd: firstGrid,
      endYmd: lastGrid,
      days: monthInfo.gridDays,
      fromIso: `${firstGrid}T00:00:00+07:00`,
      toIso: `${lastGrid}T23:59:59+07:00`,
      monthYear: monthInfo.year,
      monthNumber: monthInfo.month,
    };
  }, [view, anchorDate]);

  // Fetch calendar availability / operational entries
  React.useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setErrorMessage(null);

    if (isPublicMode) {
      api.public
        .getAvailability({
          room_id: roomIdFilter || undefined,
          building_id: buildingIdFilter || undefined,
          date_from: dateRange.fromIso,
          date_to: dateRange.toIso,
        })
        .then((res) => {
          if (cancelled) return;
          const normalized: NormalizedCalendarItem[] = [];
          for (const entry of res.entries) {
            normalized.push({
              id: entry.id,
              roomId: entry.room_id,
              roomName: entry.room_name,
              startIso: entry.start_iso,
              endIso: entry.end_iso,
              kind:
                entry.state === 'CONFIRMED'
                  ? 'CONFIRMED'
                  : entry.state === 'BLOCKED'
                    ? 'BLOCKED'
                    : 'PENDING',
              // STRICT PUBLIC ANONYMITY: status labels & counts ONLY
              label:
                entry.state === 'PENDING'
                  ? `Ada pengajuan (${entry.pending_count})`
                  : entry.state === 'BLOCKED'
                    ? entry.label_public || 'Tidak tersedia'
                    : 'Terpesan',
              pendingCount: entry.pending_count,
              anonymousOnly: true,
              rawPublic: entry,
            });
          }
          setRawItems(normalized);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          setErrorMessage(
            isApiError(err)
              ? err.message
              : 'Data ketersediaan kalender tidak dapat dimuat saat ini.',
          );
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    } else {
      api.admin
        .getCalendar({
          date_from: dateRange.fromIso,
          date_to: dateRange.toIso,
          room_id: roomIdFilter || undefined,
          building_id: buildingIdFilter || scopeBuildingId || undefined,
          unit_id: scopeFacultyId || undefined,
          include_pending: showPendingOverlay,
        })
        .then((res) => {
          if (cancelled) return;
          const normalized: NormalizedCalendarItem[] = [];

          for (const entry of res.entries) {
            const isBlock = entry.source_type === 'BLOCK';
            const isExternal = entry.source_type === 'EXTERNAL';
            normalized.push({
              id: entry.id,
              roomId: entry.room_id,
              roomName: entry.room_name || entry.room_id,
              startIso: entry.start_iso,
              endIso: entry.end_iso,
              kind: isBlock ? 'BLOCKED' : isExternal ? 'EXTERNAL' : 'CONFIRMED',
              label:
                entry.title_internal ||
                entry.reason_internal ||
                entry.title_public ||
                (isBlock ? 'Blokir Ruangan' : 'Booking Terkonfirmasi'),
              sublabel: entry.application_ref
                ? entry.application_ref
                : entry.external_source_ref
                  ? `Eksternal · ${entry.external_source_ref}`
                  : entry.block_category
                    ? `Blokir · ${entry.block_category}`
                    : undefined,
              pendingCount: 0,
              anonymousOnly: false,
              rawEntry: entry,
            });
          }

          for (const pend of res.pending_items) {
            normalized.push({
              id: pend.id,
              roomId: pend.room_id,
              roomName: pend.room_name,
              startIso: pend.start_iso,
              endIso: pend.end_iso,
              kind: 'PENDING',
              label: pend.anonymous_only
                ? `Ada ${pend.pending_count} pengajuan tahap surat (anonim)`
                : pend.event_name || `Pengajuan menunggu (${pend.pending_count})`,
              sublabel: pend.anonymous_only
                ? 'Menunggu pengajuan ke gedung'
                : pend.application_ref,
              pendingCount: pend.pending_count,
              anonymousOnly: pend.anonymous_only,
              rawPending: pend,
            });
          }

          normalized.sort(
            (a, b) => Date.parse(a.startIso) - Date.parse(b.startIso),
          );
          setRawItems(normalized);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          setErrorMessage(
            isApiError(err)
              ? err.message
              : 'Kalender operasional tidak dapat dimuat saat ini.',
          );
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [
    isPublicMode,
    roomIdFilter,
    buildingIdFilter,
    scopeBuildingId,
    scopeFacultyId,
    showPendingOverlay,
    dateRange.fromIso,
    dateRange.toIso,
    refreshTick,
  ]);

  // Apply client-side facilityTypeFilter without re-fetching availability
  const items = React.useMemo(() => {
    if (!isPublicMode || !facilityTypeFilter || rooms.length === 0) {
      return rawItems;
    }
    const allowedRoomIds = new Set(
      rooms
        .filter((r) => r.facilityType === facilityTypeFilter)
        .map((r) => r.id),
    );
    return rawItems.filter((item) => allowedRoomIds.has(item.roomId));
  }, [rawItems, isPublicMode, facilityTypeFilter, rooms]);

  // Period navigation handlers
  const handlePrev = () => {
    if (view === 'day') setAnchorDate((d) => addDaysWib(d, -1));
    else if (view === 'month') setAnchorDate((d) => shiftMonthWib(d, -1));
    else setAnchorDate((d) => addDaysWib(d, -7));
  };

  const handleNext = () => {
    if (view === 'day') setAnchorDate((d) => addDaysWib(d, 1));
    else if (view === 'month') setAnchorDate((d) => shiftMonthWib(d, 1));
    else setAnchorDate((d) => addDaysWib(d, 7));
  };

  const handleToday = () => {
    setAnchorDate(getTodayWibYmd());
  };

  // Period display title
  const periodTitle = React.useMemo(() => {
    if (view === 'day') {
      const dow = ID_WEEKDAYS_SHORT[getWibDayOfWeek(anchorDate)] ?? '';
      return `${dow}, ${formatWibDate(`${anchorDate}T12:00:00+07:00`)}`;
    }
    if (view === 'month') {
      const { year, month } = getMonthRangeWib(anchorDate);
      return `${ID_MONTHS_LONG[month - 1] ?? ''} ${year}`;
    }
    return `${formatWibDate(`${dateRange.startYmd}T12:00:00+07:00`)} – ${formatWibDate(`${dateRange.endYmd}T12:00:00+07:00`)}`;
  }, [view, anchorDate, dateRange.startYmd, dateRange.endYmd]);

  // Evaluate a 30-min slot for a specific room and date
  const evaluateSlotCell = React.useCallback(
    (
      room: ScopedRoomInfo,
      ymd: string,
      slot: HalfHourSlot,
    ): {
      state: PublicSlotState;
      pendingCount: number;
      label: string;
      matchedItem?: NormalizedCalendarItem;
    } => {
      const startIso = toWibIso(ymd, slot.start);
      const endIso = toWibIso(ymd, slot.end);

      // Opening hours check
      if (room.openingHours) {
        const dow = getWibDayOfWeek(ymd);
        const win = room.openingHours.find((w) => w.day_of_week === dow);
        if (
          !win ||
          !win.is_open ||
          slot.start < win.open_time ||
          slot.end > win.close_time
        ) {
          return {
            state: 'CLOSED',
            pendingCount: 0,
            label: 'Di luar jam buka',
          };
        }
      }

      const overlapping = items.filter(
        (it) =>
          it.roomId === room.id &&
          intervalsOverlap(startIso, endIso, it.startIso, it.endIso, 0),
      );

      const block = overlapping.find((it) => it.kind === 'BLOCKED');
      if (block) {
        return {
          state: 'BLOCKED',
          pendingCount: 0,
          label: block.label,
          matchedItem: block,
        };
      }

      const fixed = overlapping.find(
        (it) => it.kind === 'CONFIRMED' || it.kind === 'EXTERNAL',
      );
      if (fixed) {
        return {
          state: 'CONFIRMED',
          pendingCount: 0,
          label: fixed.label,
          matchedItem: fixed,
        };
      }

      const pendingItems = overlapping.filter((it) => it.kind === 'PENDING');
      const pendingCount = pendingItems.reduce(
        (sum, it) => sum + Math.max(1, it.pendingCount),
        0,
      );
      if (pendingCount > 0) {
        return {
          state: 'PENDING',
          pendingCount,
          label: isPublicMode
            ? `Ada pengajuan (${pendingCount})`
            : pendingItems[0]?.label || `Ada pengajuan (${pendingCount})`,
          matchedItem: pendingItems[0],
        };
      }

      if (isPublicMode && isPastEndTime(startIso)) {
        return {
          state: 'PAST',
          pendingCount: 0,
          label: 'Waktu berlalu',
        };
      }

      return {
        state: 'AVAILABLE',
        pendingCount: 0,
        label: 'Tersedia',
      };
    },
    [items, isPublicMode],
  );

  const handleSelectSlot = (
    room: ScopedRoomInfo,
    ymd: string,
    slot: HalfHourSlot,
    cell: ReturnType<typeof evaluateSlotCell>,
  ) => {
    const startIso = toWibIso(ymd, slot.start);
    const endIso = toWibIso(ymd, slot.end);

    if (!isPublicMode && cell.matchedItem && onEventSelect) {
      if (cell.matchedItem.rawEntry) {
        onEventSelect({ kind: 'entry', entry: cell.matchedItem.rawEntry });
        return;
      }
      if (cell.matchedItem.rawPending) {
        onEventSelect({
          kind: 'pending',
          pendingItem: cell.matchedItem.rawPending,
        });
        return;
      }
    }

    const selection: CalendarSlotSelection = {
      roomId: room.id,
      roomName: room.name,
      roomSlug: room.slug,
      buildingId: room.buildingId,
      buildingName: room.buildingName,
      facilityType: room.facilityType,
      date: ymd,
      startTime: slot.start,
      endTime: slot.end,
      startIso,
      endIso,
      state: cell.state,
      pendingCount: cell.pendingCount,
      publicLabel: cell.label,
    };

    if (onSlotSelect) {
      onSlotSelect(selection);
      return;
    }

    if (isPublicMode) {
      openOverlay('public-slot', {
        roomId: room.id,
        roomName: room.name,
        roomSlug: room.slug,
        buildingName: room.buildingName,
        facilityType: room.facilityType,
        startIso,
        endIso,
        state: cell.state,
        pendingCount: cell.pendingCount,
        publicLabel: cell.label,
      });
    }
  };

  const handleSelectItem = (item: NormalizedCalendarItem) => {
    if (!isPublicMode) {
      if (item.rawEntry) {
        onEventSelect?.({ kind: 'entry', entry: item.rawEntry });
      } else if (item.rawPending) {
        onEventSelect?.({ kind: 'pending', pendingItem: item.rawPending });
      }
      return;
    }

    const room = rooms.find((r) => r.id === item.roomId);
    if (onEventSelect && item.rawPublic) {
      onEventSelect({ kind: 'public', publicEntry: item.rawPublic });
      return;
    }

    if (!room) return;
    const slotState: PublicSlotState =
      item.kind === 'BLOCKED'
        ? 'BLOCKED'
        : item.kind === 'PENDING'
          ? 'PENDING'
          : 'CONFIRMED';

    const startParts = extractWibDateAndTime(item.startIso);
    const endParts = extractWibDateAndTime(item.endIso);

    if (onSlotSelect && startParts && endParts) {
      onSlotSelect({
        roomId: room.id,
        roomName: room.name,
        roomSlug: room.slug,
        buildingId: room.buildingId,
        buildingName: room.buildingName,
        facilityType: room.facilityType,
        date: startParts.date,
        startTime: startParts.time,
        endTime: endParts.time,
        startIso: item.startIso,
        endIso: item.endIso,
        state: slotState,
        pendingCount: item.pendingCount,
        publicLabel: item.label,
      });
      return;
    }

    openOverlay('public-slot', {
      roomId: room.id,
      roomName: room.name,
      roomSlug: room.slug,
      buildingName: room.buildingName,
      facilityType: room.facilityType,
      startIso: item.startIso,
      endIso: item.endIso,
      state: slotState,
      pendingCount: item.pendingCount,
      publicLabel: item.label,
    });
  };

  // Helper to get events overlapping a given WIB day
  const getItemsForDay = React.useCallback(
    (ymd: string): NormalizedCalendarItem[] => {
      const dayStart = `${ymd}T00:00:00+07:00`;
      const dayEnd = `${ymd}T23:59:59+07:00`;
      return items.filter((it) =>
        intervalsOverlap(it.startIso, it.endIso, dayStart, dayEnd, 0),
      );
    },
    [items],
  );

  // Active filter count for mobile drawer badge
  const activeFilterCount =
    (isPublicMode && facilityTypeFilter ? 1 : 0) +
    (!scopeBuildingId && buildingIdFilter ? 1 : 0) +
    (roomIdFilter ? 1 : 0);

  const openMobileFilters = () => {
    setDraftType(facilityTypeFilter);
    setDraftBuilding(buildingIdFilter);
    setDraftRoom(roomIdFilter);
    setMobileFilterOpen(true);
  };

  const applyMobileFilters = () => {
    setFacilityTypeFilter(draftType);
    setBuildingIdFilter(scopeBuildingId || draftBuilding);
    setRoomIdFilter(draftRoom);
  };

  const resetMobileFilters = () => {
    setDraftType('');
    setDraftBuilding(scopeBuildingId || '');
    setDraftRoom('');
  };

  const draftBuildings = React.useMemo(() => {
    if (!isPublicMode || !draftType) return buildings;
    return buildings.filter((b) => b.facility_type === draftType);
  }, [buildings, isPublicMode, draftType]);

  const draftRooms = React.useMemo(() => {
    return rooms.filter((r) => {
      if (isPublicMode && draftType && r.facilityType !== draftType) return false;
      if (draftBuilding && r.buildingId !== draftBuilding) return false;
      return true;
    });
  }, [rooms, isPublicMode, draftType, draftBuilding]);

  // Rooms to display in timetable day view when no single room selected:
  // pick selectedRoom, or first room if only 1 exists, else show multi-room agenda/list per day
  const timetableRoom: ScopedRoomInfo | null =
    selectedRoom ?? (visibleRooms.length === 1 ? visibleRooms[0]! : null);

  const slotButtonClasses = (state: PublicSlotState): string => {
    switch (state) {
      case 'AVAILABLE':
        return 'border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--text-primary)] hover:border-[var(--primary)] hover:bg-[var(--brand-50)]';
      case 'PENDING':
        return 'border-[var(--warning-border)]/45 bg-[var(--warning-bg)] text-[var(--warning-fg)] hover:border-[var(--warning-border)]';
      case 'CONFIRMED':
        return 'border-[var(--success-border)]/45 bg-[var(--success-bg)] text-[var(--success-fg)] hover:border-[var(--success-border)]';
      case 'BLOCKED':
        return 'slot-unavailable-pattern hover:opacity-90';
      case 'CLOSED':
      case 'PAST':
      default:
        return 'border-[var(--border-subtle)] bg-[var(--slate-100)] text-[var(--text-secondary)] opacity-80';
    }
  };

  const itemCardClasses = (kind: NormalizedCalendarItem['kind']): string => {
    switch (kind) {
      case 'CONFIRMED':
        return 'border-[var(--success-border)]/40 bg-[var(--success-bg)] text-[var(--success-fg)]';
      case 'EXTERNAL':
        return 'border-[var(--info-border)]/40 bg-[var(--info-bg)] text-[var(--info-fg)]';
      case 'BLOCKED':
        return 'slot-unavailable-pattern';
      case 'PENDING':
      default:
        return 'border-[var(--warning-border)]/45 bg-[var(--warning-bg)] text-[var(--warning-fg)]';
    }
  };

  return (
    <div className={['space-y-5', className].filter(Boolean).join(' ')}>
      {/* Top filter & toolbar card */}
      <div className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface)] p-4 shadow-[var(--shadow-1)] md:p-5">
        {/* Desktop selectors (>=1024px) */}
        <div className="hidden flex-wrap items-end gap-3 lg:flex">
          {isPublicMode ? (
            <Select
              label="Jenis Fasilitas"
              value={facilityTypeFilter}
              onChange={(e) => {
                const nextType = e.target.value as '' | FacilityType;
                setFacilityTypeFilter(nextType);
                setBuildingIdFilter('');
                setRoomIdFilter('');
              }}
              options={[
                { value: '', label: 'Semua Fasilitas' },
                { value: 'PUBLIC', label: 'Fasilitas Umum' },
                { value: 'FACULTY', label: 'Fasilitas Fakultas' },
              ]}
              containerClassName="min-w-[180px] flex-1"
            />
          ) : null}

          {!scopeBuildingId ? (
            <Select
              label="Gedung"
              value={buildingIdFilter}
              onChange={(e) => {
                setBuildingIdFilter(e.target.value);
                setRoomIdFilter('');
              }}
              options={[
                { value: '', label: 'Semua Gedung' },
                ...visibleBuildings.map((b) => ({
                  value: b.id,
                  label: b.name,
                })),
              ]}
              containerClassName="min-w-[200px] flex-1"
            />
          ) : null}

          <Select
            label="Ruangan"
            value={roomIdFilter}
            onChange={(e) => setRoomIdFilter(e.target.value)}
            options={[
              { value: '', label: 'Semua Ruangan (Ringkasan)' },
              ...visibleRooms.map((r) => ({
                value: r.id,
                label: `${r.name} — ${r.buildingName}`,
              })),
            ]}
            containerClassName="min-w-[240px] flex-[1.4]"
          />

          {!isPublicMode ? (
            <div className="flex flex-wrap items-center gap-2 pb-0.5">
              {onCreateBlock ? (
                <Button
                  variant="secondary"
                  size="md"
                  leadingIcon={<Ban className="h-4 w-4" />}
                  onClick={() =>
                    onCreateBlock({
                      roomId: roomIdFilter || undefined,
                      date: anchorDate,
                    })
                  }
                >
                  Tambah Blokir
                </Button>
              ) : null}
              {onCreateExternal ? (
                <Button
                  variant="primary"
                  size="md"
                  leadingIcon={<Plus className="h-4 w-4" />}
                  onClick={() =>
                    onCreateExternal({
                      roomId: roomIdFilter || undefined,
                      date: anchorDate,
                    })
                  }
                >
                  Jadwal Eksternal
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Mobile filter button + admin actions (<1024px) */}
        <div className="flex flex-wrap items-center justify-between gap-2 lg:hidden">
          <Button
            variant="secondary"
            leadingIcon={<SlidersHorizontal className="h-4 w-4" />}
            onClick={openMobileFilters}
          >
            <span>Filter Ruangan</span>
            {activeFilterCount > 0 ? (
              <span className="tabular ml-1 rounded-full bg-[var(--brand-50)] px-1.5 py-0.5 text-[12px] font-semibold text-[var(--brand-800)]">
                {activeFilterCount}
              </span>
            ) : null}
          </Button>

          {!isPublicMode && (onCreateBlock || onCreateExternal) ? (
            <div className="flex flex-wrap items-center gap-2">
              {onCreateBlock ? (
                <Button
                  variant="secondary"
                  size="sm"
                  leadingIcon={<Ban className="h-4 w-4" />}
                  onClick={() =>
                    onCreateBlock({
                      roomId: roomIdFilter || undefined,
                      date: anchorDate,
                    })
                  }
                >
                  Blokir
                </Button>
              ) : null}
              {onCreateExternal ? (
                <Button
                  variant="primary"
                  size="sm"
                  leadingIcon={<Plus className="h-4 w-4" />}
                  onClick={() =>
                    onCreateExternal({
                      roomId: roomIdFilter || undefined,
                      date: anchorDate,
                    })
                  }
                >
                  Eksternal
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Admin pending overlay switch */}
        {!isPublicMode ? (
          <div className="border-t border-[var(--border-subtle)] pt-3">
            <Switch
              label="Tampilkan overlay pengajuan menunggu"
              description={
                mode === 'logas'
                  ? 'Pengajuan tahap surat sebelum masuk gedung ditampilkan secara anonim (jumlah saja).'
                  : 'Menampilkan pengajuan aktif yang belum terkonfirmasi di atas jadwal tetap.'
              }
              checked={showPendingOverlay}
              onCheckedChange={setShowPendingOverlay}
            />
          </div>
        ) : null}

        {/* Navigation bar: Prev / Today / Next, Period title, View switcher, WIB indicator */}
        <div className="flex flex-col gap-3 border-t border-[var(--border-subtle)] pt-4 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center rounded-[var(--radius-md)] bg-[var(--slate-100)] p-0.5">
              <button
                type="button"
                onClick={handlePrev}
                aria-label="Periode sebelumnya"
                className="inline-flex h-[44px] w-[44px] cursor-pointer items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-primary)] hover:bg-[var(--surface)] md:h-[38px] md:w-[38px]"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleToday}
                className="min-h-[44px] cursor-pointer rounded-[var(--radius-sm)] px-3 text-[13px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface)] md:min-h-[38px]"
              >
                Hari Ini
              </button>
              <button
                type="button"
                onClick={handleNext}
                aria-label="Periode berikutnya"
                className="inline-flex h-[44px] w-[44px] cursor-pointer items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-primary)] hover:bg-[var(--surface)] md:h-[38px] md:w-[38px]"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <input
              type="date"
              aria-label="Pilih tanggal kalender WIB"
              value={anchorDate}
              onChange={(e) => {
                if (isValidYmd(e.target.value)) {
                  setAnchorDate(e.target.value);
                }
              }}
              className="field tabular min-h-[44px] w-auto py-1.5 text-[16px] md:min-h-[40px] md:text-[13px]"
            />

            <h2 className="heading-4 tabular text-[var(--text-primary)]">
              {periodTitle}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Explicit WIB timezone badge */}
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--slate-100)] px-3 py-1 text-[12px] font-semibold text-[var(--text-secondary)]">
              <Globe className="h-3.5 w-3.5 text-[var(--primary)]" aria-hidden="true" />
              <span>WIB (Asia/Jakarta)</span>
            </span>

            {/* View Switcher */}
            <div
              role="group"
              aria-label="Tampilan kalender"
              className="inline-flex items-center rounded-[var(--radius-md)] bg-[var(--slate-100)] p-1"
            >
              {(
                [
                  { id: 'day', label: 'Hari' },
                  { id: 'week', label: 'Minggu', desktopPreferred: true },
                  { id: 'month', label: 'Bulan' },
                  { id: 'agenda', label: 'Agenda' },
                ] as Array<{
                  id: CalendarViewType;
                  label: string;
                  desktopPreferred?: boolean;
                }>
              ).map((opt) => {
                const active = view === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setView(opt.id)}
                    className={[
                      'min-h-[44px] cursor-pointer rounded-[var(--radius-sm)] px-3 text-[13px] font-semibold transition-colors md:min-h-[36px]',
                      opt.desktopPreferred ? 'hidden sm:inline-flex sm:items-center' : 'inline-flex items-center',
                      active
                        ? 'bg-[var(--surface)] text-[var(--primary)] shadow-[var(--shadow-1)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
                    ].join(' ')}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Legend with icons + full Indonesian text */}
        <div
          aria-label="Legenda status kalender"
          className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[var(--border-subtle)] pt-3 text-[12px] font-medium text-[var(--text-secondary)]"
        >
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-[var(--radius-xs)] bg-[var(--brand-50)] text-[var(--primary)]">
              <Check className="h-3 w-3" aria-hidden="true" />
            </span>
            <span>Tersedia</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-[var(--radius-xs)] bg-[var(--warning-bg)] text-[var(--warning-fg)]">
              <TriangleAlert className="h-3 w-3" aria-hidden="true" />
            </span>
            <span>Ada pengajuan (belum terkunci)</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-[var(--radius-xs)] bg-[var(--success-bg)] text-[var(--success-fg)]">
              <CalendarCheck className="h-3 w-3" aria-hidden="true" />
            </span>
            <span>{isPublicMode ? 'Terpesan' : 'Booking Terkonfirmasi'}</span>
          </span>
          {!isPublicMode ? (
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-[var(--radius-xs)] bg-[var(--info-bg)] text-[var(--info-fg)]">
                <CalendarPlus className="h-3 w-3" aria-hidden="true" />
              </span>
              <span>Jadwal Eksternal</span>
            </span>
          ) : null}
          <span className="inline-flex items-center gap-1.5">
            <span className="slot-unavailable-pattern inline-flex h-5 w-5 items-center justify-center rounded-[var(--radius-xs)] border-0">
              <Ban className="h-3 w-3" aria-hidden="true" />
            </span>
            <span>Tidak tersedia / Blokir</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-[var(--radius-xs)] bg-[var(--slate-100)] text-[var(--text-secondary)]">
              <Lock className="h-3 w-3" aria-hidden="true" />
            </span>
            <span>Di luar jam buka</span>
          </span>
        </div>
      </div>

      {/* Main calendar canvas (loading/error NEVER presented as available) */}
      {errorMessage ? (
        <ErrorState
          title="Jadwal kalender tidak dapat dimuat"
          description={errorMessage}
          onRetry={() => setRefreshTick((t) => t + 1)}
        />
      ) : loading || metaLoading ? (
        <div
          aria-busy="true"
          aria-label="Memuat jadwal kalender"
          className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface)] p-5"
        >
          <Skeleton className="h-7 w-64" />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-4">
            {Array.from({ length: 8 }).map((_, idx) => (
              <Skeleton key={idx} className="h-20 w-full" />
            ))}
          </div>
        </div>
      ) : visibleRooms.length === 0 ? (
        <EmptyState
          icon={<Building2 className="h-7 w-7" />}
          title="Belum ada ruangan pada cakupan kalender ini"
          description={
            isPublicMode
              ? 'Belum ada fasilitas aktif yang sesuai dengan pilihan filter Anda. Reset filter untuk melihat seluruh ruangan kampus.'
              : 'Belum ada ruangan aktif dalam cakupan unit atau gedung yang dipilih.'
          }
          action={
            isPublicMode && (facilityTypeFilter || buildingIdFilter || roomIdFilter) ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setFacilityTypeFilter('');
                  setBuildingIdFilter('');
                  setRoomIdFilter('');
                }}
              >
                Tampilkan Semua Fasilitas
              </Button>
            ) : undefined
          }
        />
      ) : (
        <PanelPresence
          panelKey={`${view}-${anchorDate}-${roomIdFilter}-${buildingIdFilter}`}
        >
          {/* --- DAY VIEW --- */}
          {view === 'day' ? (
            <div className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface)] p-4 md:p-5">
              {timetableRoom ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
                    <div>
                      <h3 className="heading-4 text-[var(--text-primary)]">
                        {timetableRoom.name}
                      </h3>
                      <p className="text-[13px] text-[var(--text-secondary)]">
                        {timetableRoom.buildingName} · Interval 30 menit (WIB).
                        Pilih slot untuk melihat detail atau mengajukan peminjaman.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    {HALF_HOUR_SLOTS.map((slot) => {
                      const cell = evaluateSlotCell(
                        timetableRoom,
                        anchorDate,
                        slot,
                      );
                      const isDisabledBtn =
                        isPublicMode &&
                        (cell.state === 'CLOSED' || cell.state === 'PAST');
                      return (
                        <button
                          key={slot.start}
                          type="button"
                          disabled={isDisabledBtn}
                          onClick={() =>
                            handleSelectSlot(timetableRoom, anchorDate, slot, cell)
                          }
                          aria-label={`${timetableRoom.name}, ${slot.start.replace(':', '.')} sampai ${slot.end.replace(':', '.')} WIB, status ${cell.label}`}
                          className={[
                            'flex min-h-[56px] w-full cursor-pointer flex-col items-start justify-between gap-1 rounded-[var(--radius-md)] border px-3 py-2.5 text-left transition-colors disabled:cursor-not-allowed',
                            slotButtonClasses(cell.state),
                          ].join(' ')}
                        >
                          <span className="tabular text-[12px] font-semibold">
                            {slot.start.replace(':', '.')}–{slot.end.replace(':', '.')} WIB
                          </span>
                          <span className="line-clamp-1 text-[13px] font-medium">
                            {cell.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                /* All rooms day summary */
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
                    <p className="text-[13px] text-[var(--text-secondary)]">
                      Menampilkan ringkasan jadwal semua ruangan pada{' '}
                      <strong className="text-[var(--text-primary)]">
                        {periodTitle}
                      </strong>
                      . Pilih satu ruangan pada filter untuk melihat grid slot 30 menit.
                    </p>
                  </div>

                  {getItemsForDay(anchorDate).length === 0 ? (
                    <EmptyState
                      icon={<CalendarIcon className="h-7 w-7" />}
                      title="Belum ada jadwal tercatat pada hari ini"
                      description="Pilih salah satu ruangan pada menu filter di atas untuk mengecek slot 30 menit yang tersedia."
                      className="border-0 py-8"
                    />
                  ) : (
                    <ul className="m-0 list-none space-y-2.5 p-0">
                      {getItemsForDay(anchorDate).map((item) => (
                        <li key={item.id}>
                          <button
                            type="button"
                            onClick={() => handleSelectItem(item)}
                            className={[
                              'flex min-h-[56px] w-full cursor-pointer flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border px-4 py-3 text-left transition-colors hover:shadow-[var(--shadow-1)]',
                              itemCardClasses(item.kind),
                            ].join(' ')}
                          >
                            <div className="min-w-0 space-y-0.5">
                              <p className="text-[14px] font-semibold">
                                {item.roomName}
                              </p>
                              <p className="tabular text-[13px] opacity-90">
                                {formatWibTime(item.startIso)}–{formatWibTime(item.endIso)} WIB
                                {item.sublabel ? ` · ${item.sublabel}` : ''}
                              </p>
                            </div>
                            <span className="text-[13px] font-semibold">
                              {item.label}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          ) : null}

          {/* --- WEEK VIEW --- */}
          {view === 'week' ? (
            <div className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface)]">
              {timetableRoom ? (
                /* True 30-min timetable grid when a room is selected */
                <div className="overflow-x-auto">
                  <div className="border-b border-[var(--border-subtle)] bg-[var(--slate-50)] px-4 py-2.5 text-[13px] text-[var(--text-secondary)]">
                    Jadwal mingguan 30 menit:{' '}
                    <strong className="text-[var(--text-primary)]">
                      {timetableRoom.name}
                    </strong>{' '}
                    ({timetableRoom.buildingName})
                  </div>
                  <table className="w-full min-w-[760px] border-collapse text-left">
                    <caption className="sr-only">
                      Jadwal mingguan {timetableRoom.name} dalam interval 30 menit WIB
                    </caption>
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)] bg-[var(--slate-50)]">
                        <th
                          scope="col"
                          className="sticky left-0 z-10 w-[88px] border-r border-[var(--border-subtle)] bg-[var(--slate-50)] px-3 py-2.5 text-[12px] font-semibold text-[var(--text-secondary)]"
                        >
                          WIB
                        </th>
                        {dateRange.days.map((dayYmd) => {
                          const dow = ID_WEEKDAYS_SHORT[getWibDayOfWeek(dayYmd)] ?? '';
                          const isToday = dayYmd === todayYmd;
                          return (
                            <th
                              key={dayYmd}
                              scope="col"
                              className={[
                                'min-w-[96px] border-r border-[var(--border-subtle)] px-2 py-2.5 text-center text-[12px] font-semibold last:border-r-0',
                                isToday
                                  ? 'bg-[var(--brand-50)] text-[var(--brand-800)]'
                                  : 'text-[var(--text-secondary)]',
                              ].join(' ')}
                            >
                              <div>{dow}</div>
                              <div className="tabular text-[13px] font-bold text-[var(--text-primary)]">
                                {dayYmd.slice(8, 10)}/{dayYmd.slice(5, 7)}
                              </div>
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {HALF_HOUR_SLOTS.map((slot) => (
                        <tr key={slot.start}>
                          <th
                            scope="row"
                            className="tabular sticky left-0 z-10 border-r border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-1.5 text-[12px] font-semibold text-[var(--text-secondary)]"
                          >
                            {slot.label}
                          </th>
                          {dateRange.days.map((dayYmd) => {
                            const cell = evaluateSlotCell(
                              timetableRoom,
                              dayYmd,
                              slot,
                            );
                            const isDisabledBtn =
                              isPublicMode &&
                              (cell.state === 'CLOSED' || cell.state === 'PAST');
                            return (
                              <td
                                key={`${dayYmd}-${slot.start}`}
                                className="border-r border-[var(--border-subtle)] p-1 last:border-r-0"
                              >
                                <button
                                  type="button"
                                  disabled={isDisabledBtn}
                                  onClick={() =>
                                    handleSelectSlot(
                                      timetableRoom,
                                      dayYmd,
                                      slot,
                                      cell,
                                    )
                                  }
                                  aria-label={`${timetableRoom.name}, ${dayYmd}, ${slot.start.replace(':', '.')}–${slot.end.replace(':', '.')} WIB, ${cell.label}`}
                                  className={[
                                    'flex min-h-[34px] w-full cursor-pointer items-center justify-center rounded-[var(--radius-xs)] border px-1.5 text-center text-[11px] leading-[14px] font-semibold transition-colors disabled:cursor-not-allowed',
                                    slotButtonClasses(cell.state),
                                  ].join(' ')}
                                >
                                  <span className="truncate">
                                    {cell.state === 'AVAILABLE'
                                      ? 'Tersedia'
                                      : cell.state === 'CLOSED'
                                        ? 'Tutup'
                                        : cell.state === 'PAST'
                                          ? 'Lewat'
                                          : cell.label}
                                  </span>
                                </button>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                /* Multi-room week columns */
                <div className="grid grid-cols-1 divide-y divide-[var(--border-subtle)] md:grid-cols-7 md:divide-x md:divide-y-0">
                  {dateRange.days.map((dayYmd) => {
                    const dayItems = getItemsForDay(dayYmd);
                    const dow = ID_WEEKDAYS_SHORT[getWibDayOfWeek(dayYmd)] ?? '';
                    const isToday = dayYmd === todayYmd;
                    return (
                      <div
                        key={dayYmd}
                        className="flex min-h-[220px] min-w-0 flex-col"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setAnchorDate(dayYmd);
                            setView('day');
                          }}
                          className={[
                            'flex w-full cursor-pointer items-center justify-between border-b border-[var(--border-subtle)] px-3 py-2.5 text-left transition-colors hover:bg-[var(--surface-hover)] md:flex-col md:items-center md:text-center',
                            isToday ? 'bg-[var(--brand-50)]' : 'bg-[var(--slate-50)]',
                          ].join(' ')}
                        >
                          <span className="text-[12px] font-semibold text-[var(--text-secondary)]">
                            {dow}
                          </span>
                          <span
                            className={[
                              'tabular text-[14px] font-bold',
                              isToday
                                ? 'text-[var(--brand-800)]'
                                : 'text-[var(--text-primary)]',
                            ].join(' ')}
                          >
                            {dayYmd.slice(8, 10)}/{dayYmd.slice(5, 7)}
                          </span>
                        </button>

                        <div className="flex-1 space-y-2 p-2">
                          {dayItems.length === 0 ? (
                            <p className="py-4 text-center text-[12px] text-[var(--text-muted)]">
                              Kosong
                            </p>
                          ) : (
                            dayItems.map((item) => (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => handleSelectItem(item)}
                                className={[
                                  'w-full cursor-pointer rounded-[var(--radius-sm)] border p-2 text-left text-[12px] leading-[16px] transition-shadow hover:shadow-[var(--shadow-1)]',
                                  itemCardClasses(item.kind),
                                ].join(' ')}
                              >
                                <p className="tabular font-semibold">
                                  {formatWibTime(item.startIso)}–
                                  {formatWibTime(item.endIso)}
                                </p>
                                <p className="mt-0.5 truncate font-medium">
                                  {item.roomName}
                                </p>
                                <p className="mt-0.5 truncate text-[11px] opacity-90">
                                  {item.label}
                                </p>
                              </button>
                            ))
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : null}

          {/* --- MONTH VIEW --- */}
          {view === 'month' ? (
            <div className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface)]">
              <div className="grid grid-cols-7 border-b border-[var(--border-subtle)] bg-[var(--slate-50)] text-center text-[12px] font-semibold text-[var(--text-secondary)]">
                {['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map((d) => (
                  <div key={d} className="py-2.5">
                    {d}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 divide-x divide-y divide-[var(--border-subtle)]">
                {dateRange.days.map((dayYmd) => {
                  const dayItems = getItemsForDay(dayYmd);
                  const confirmedCount = dayItems.filter(
                    (i) => i.kind === 'CONFIRMED' || i.kind === 'EXTERNAL',
                  ).length;
                  const pendingCount = dayItems
                    .filter((i) => i.kind === 'PENDING')
                    .reduce((sum, i) => sum + Math.max(1, i.pendingCount), 0);
                  const blockedCount = dayItems.filter(
                    (i) => i.kind === 'BLOCKED',
                  ).length;
                  const inCurrentMonth =
                    Number(dayYmd.slice(5, 7)) === (dateRange.monthNumber ?? 0);
                  const isToday = dayYmd === todayYmd;

                  return (
                    <button
                      key={dayYmd}
                      type="button"
                      onClick={() => {
                        setAnchorDate(dayYmd);
                        setView('day');
                      }}
                      aria-label={`${formatWibDate(`${dayYmd}T12:00:00+07:00`)}, ${confirmedCount} terpesan, ${pendingCount} pengajuan, ${blockedCount} blokir`}
                      className={[
                        'flex min-h-[82px] min-w-0 cursor-pointer flex-col items-start justify-between overflow-hidden p-1.5 text-left transition-colors hover:bg-[var(--surface-hover)] sm:min-h-[104px] sm:p-2.5',
                        inCurrentMonth
                          ? 'bg-[var(--surface)]'
                          : 'bg-[var(--slate-50)] opacity-60',
                      ].join(' ')}
                    >
                      <span
                        className={[
                          'tabular inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold',
                          isToday
                            ? 'bg-[var(--primary)] text-[var(--white)]'
                            : 'text-[var(--text-primary)]',
                        ].join(' ')}
                      >
                        {Number(dayYmd.slice(8, 10))}
                      </span>

                      <div className="mt-1 flex w-full min-w-0 flex-col gap-1">
                        {confirmedCount > 0 ? (
                          <span className="tabular block w-full truncate rounded-[var(--radius-xs)] bg-[var(--success-bg)] px-1 py-0.5 text-[10px] font-semibold text-[var(--success-fg)] sm:px-1.5 sm:text-[11px]">
                            {confirmedCount} terpesan
                          </span>
                        ) : null}
                        {pendingCount > 0 ? (
                          <span className="tabular block w-full truncate rounded-[var(--radius-xs)] bg-[var(--warning-bg)] px-1 py-0.5 text-[10px] font-semibold text-[var(--warning-fg)] sm:px-1.5 sm:text-[11px]">
                            {pendingCount} pengajuan
                          </span>
                        ) : null}
                        {blockedCount > 0 ? (
                          <span className="tabular block w-full truncate rounded-[var(--radius-xs)] bg-[var(--unavailable-bg)] px-1 py-0.5 text-[10px] font-semibold text-[var(--unavailable-fg)] sm:px-1.5 sm:text-[11px]">
                            {blockedCount} blokir
                          </span>
                        ) : null}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* --- AGENDA VIEW (Keyboard-accessible chronological list) --- */}
          {view === 'agenda' ? (
            <div className="space-y-4">
              {dateRange.days.every((d) => getItemsForDay(d).length === 0) ? (
                <EmptyState
                  icon={<List className="h-7 w-7" />}
                  title="Belum ada agenda pada minggu ini"
                  description="Tidak ada jadwal terpesan, blokir, ataupun pengajuan aktif dalam rentang tanggal yang dipilih. Anda dapat beralih ke tampilan Hari untuk memilih slot kosong."
                  action={
                    <Button variant="secondary" onClick={() => setView('day')}>
                      Buka Tampilan Hari (Slot 30 Menit)
                    </Button>
                  }
                />
              ) : (
                dateRange.days.map((dayYmd) => {
                  const dayItems = getItemsForDay(dayYmd);
                  if (dayItems.length === 0) return null;
                  const dow = ID_WEEKDAYS_SHORT[getWibDayOfWeek(dayYmd)] ?? '';

                  return (
                    <section
                      key={dayYmd}
                      aria-label={`Agenda ${dow} ${formatWibDate(`${dayYmd}T12:00:00+07:00`)}`}
                      className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface)]"
                    >
                      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--slate-50)] px-4 py-2.5">
                        <h3 className="text-[14px] font-semibold text-[var(--text-primary)]">
                          {dow}, {formatWibDate(`${dayYmd}T12:00:00+07:00`)}
                        </h3>
                        <button
                          type="button"
                          onClick={() => {
                            setAnchorDate(dayYmd);
                            setView('day');
                          }}
                          className="btn btn-link min-h-[44px] text-[13px] md:min-h-[36px]"
                        >
                          Lihat slot harian
                        </button>
                      </div>

                      <ul className="m-0 divide-y divide-[var(--border-subtle)] list-none p-0">
                        {dayItems.map((item) => (
                          <li key={item.id}>
                            <button
                              type="button"
                              onClick={() => handleSelectItem(item)}
                              className="flex min-h-[60px] w-full cursor-pointer flex-wrap items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--surface-hover)]"
                            >
                              <div className="min-w-0 space-y-1">
                                <p className="text-[14px] font-semibold text-[var(--text-primary)]">
                                  {item.roomName}
                                </p>
                                <p className="tabular flex items-center gap-1.5 text-[13px] text-[var(--text-secondary)]">
                                  <Clock
                                    className="h-3.5 w-3.5 shrink-0"
                                    aria-hidden="true"
                                  />
                                  <span>
                                    {formatWibInterval(item.startIso, item.endIso)}
                                  </span>
                                  {item.sublabel ? (
                                    <span className="mono-ref">· {item.sublabel}</span>
                                  ) : null}
                                </p>
                              </div>

                              <ToneBadge
                                tone={
                                  item.kind === 'CONFIRMED'
                                    ? 'success'
                                    : item.kind === 'EXTERNAL'
                                      ? 'info'
                                      : item.kind === 'BLOCKED'
                                        ? 'unavailable'
                                        : 'warning'
                                }
                                icon={
                                  item.kind === 'CONFIRMED'
                                    ? 'CalendarCheck'
                                    : item.kind === 'EXTERNAL'
                                      ? 'CalendarPlus'
                                      : item.kind === 'BLOCKED'
                                        ? 'Ban'
                                        : 'TriangleAlert'
                                }
                                label={item.label}
                              />
                            </button>
                          </li>
                        ))}
                      </ul>
                    </section>
                  );
                })
              )}
            </div>
          ) : null}
        </PanelPresence>
      )}

      {/* Mobile & tablet filter drawer (<1024px) */}
      <MobileFilterDrawer
        open={mobileFilterOpen}
        onOpenChange={setMobileFilterOpen}
        title="Filter Kalender"
        activeCount={
          (isPublicMode && draftType ? 1 : 0) +
          (!scopeBuildingId && draftBuilding ? 1 : 0) +
          (draftRoom ? 1 : 0)
        }
        onApply={applyMobileFilters}
        onReset={resetMobileFilters}
        onCancel={() => {
          setDraftType(facilityTypeFilter);
          setDraftBuilding(buildingIdFilter);
          setDraftRoom(roomIdFilter);
        }}
      >
        {isPublicMode ? (
          <Select
            label="Jenis Fasilitas"
            value={draftType}
            onChange={(e) => {
              setDraftType(e.target.value as '' | FacilityType);
              setDraftBuilding('');
              setDraftRoom('');
            }}
            options={[
              { value: '', label: 'Semua Fasilitas' },
              { value: 'PUBLIC', label: 'Fasilitas Umum' },
              { value: 'FACULTY', label: 'Fasilitas Fakultas' },
            ]}
          />
        ) : null}

        {!scopeBuildingId ? (
          <Select
            label="Gedung"
            value={draftBuilding}
            onChange={(e) => {
              setDraftBuilding(e.target.value);
              setDraftRoom('');
            }}
            options={[
              { value: '', label: 'Semua Gedung' },
              ...draftBuildings.map((b) => ({ value: b.id, label: b.name })),
            ]}
          />
        ) : null}

        <Select
          label="Ruangan"
          value={draftRoom}
          onChange={(e) => setDraftRoom(e.target.value)}
          options={[
            { value: '', label: 'Semua Ruangan (Ringkasan)' },
            ...draftRooms.map((r) => ({
              value: r.id,
              label: `${r.name} — ${r.buildingName}`,
            })),
          ]}
        />
      </MobileFilterDrawer>
    </div>
  );
}
