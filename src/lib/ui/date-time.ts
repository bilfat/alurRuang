// Explicit Asia/Jakarta (WIB) date/time formatting and half-open interval math.
// PRD Ref: BR01, BR02, BR15, §19.3; Design Ref: §10, §16.3

export const WIB_TIMEZONE = 'Asia/Jakarta';

const ID_SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const;

interface WibParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  hour: string; // HH
  minute: string; // mm
}

const wibPartsFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: WIB_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

function parseWibParts(iso: string): WibParts | null {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;

  const parts = wibPartsFormatter.formatToParts(new Date(ms));
  let year = 0;
  let month = 0;
  let day = 0;
  let hour = '00';
  let minute = '00';

  for (const part of parts) {
    if (part.type === 'year') year = Number(part.value);
    if (part.type === 'month') month = Number(part.value);
    if (part.type === 'day') day = Number(part.value);
    if (part.type === 'hour') hour = part.value === '24' ? '00' : part.value;
    if (part.type === 'minute') minute = part.value;
  }

  if (!year || !month || !day) return null;
  return { year, month, day, hour, minute };
}

/**
 * Formats an ISO timestamp into Indonesian WIB date: e.g. `20 Des 2026`.
 */
export function formatWibDate(iso: string): string {
  const p = parseWibParts(iso);
  if (!p) return '—';
  const monthLabel = ID_SHORT_MONTHS[p.month - 1] ?? '';
  return `${p.day} ${monthLabel} ${p.year}`;
}

/**
 * Formats an ISO timestamp into WIB clock time: e.g. `08.00`.
 */
export function formatWibTime(iso: string): string {
  const p = parseWibParts(iso);
  if (!p) return '—';
  return `${p.hour}.${p.minute}`;
}

/**
 * Formats an ISO timestamp into full WIB date and time: e.g. `20 Des 2026, 08.00 WIB`.
 */
export function formatWibDateTime(iso: string): string {
  const p = parseWibParts(iso);
  if (!p) return '—';
  const monthLabel = ID_SHORT_MONTHS[p.month - 1] ?? '';
  return `${p.day} ${monthLabel} ${p.year}, ${p.hour}.${p.minute} WIB`;
}

/**
 * Formats a start/end ISO interval into canonical WIB representation:
 * Same day: `20 Des 2026, 08.00–10.00 WIB`.
 * Multi-day: `20 Des 2026, 22.00 WIB – 21 Des 2026, 01.00 WIB`.
 */
export function formatWibInterval(startIso: string, endIso: string): string {
  const start = parseWibParts(startIso);
  const end = parseWibParts(endIso);
  if (!start || !end) return '—';

  const startMonth = ID_SHORT_MONTHS[start.month - 1] ?? '';
  const endMonth = ID_SHORT_MONTHS[end.month - 1] ?? '';

  const sameDay =
    start.year === end.year &&
    start.month === end.month &&
    start.day === end.day;

  if (sameDay) {
    return `${start.day} ${startMonth} ${start.year}, ${start.hour}.${start.minute}–${end.hour}.${end.minute} WIB`;
  }

  return `${start.day} ${startMonth} ${start.year}, ${start.hour}.${start.minute} WIB – ${end.day} ${endMonth} ${end.year}, ${end.hour}.${end.minute} WIB`;
}

/**
 * Checks half-open interval overlap `[aStart, aEnd)` vs `[bStart, bEnd)` with optional buffer (minutes).
 * Adjacent intervals (e.g. 08:00–10:00 and 10:00–12:00) do NOT overlap when `bufferMinutes === 0`,
 * and DO overlap when `bufferMinutes > 0`.
 */
export function intervalsOverlap(
  aStart: string,
  aEnd: string,
  bStart: string,
  bEnd: string,
  bufferMinutes = 0,
): boolean {
  const aStartMs = Date.parse(aStart);
  const aEndMs = Date.parse(aEnd);
  const bStartMs = Date.parse(bStart);
  const bEndMs = Date.parse(bEnd);

  if (
    !Number.isFinite(aStartMs) ||
    !Number.isFinite(aEndMs) ||
    !Number.isFinite(bStartMs) ||
    !Number.isFinite(bEndMs)
  ) {
    return false;
  }

  if (aStartMs >= aEndMs || bStartMs >= bEndMs) {
    return false;
  }

  const bufferMs = Math.max(0, bufferMinutes) * 60_000;
  return aStartMs < bEndMs + bufferMs && bStartMs < aEndMs + bufferMs;
}

/**
 * Returns true when `endIso <= nowIso` (comparing exact instants; WIB offset respected automatically).
 */
export function isPastEndTime(endIso: string, nowIso?: string): boolean {
  const endMs = Date.parse(endIso);
  const nowMs = nowIso !== undefined ? Date.parse(nowIso) : Date.now();
  if (!Number.isFinite(endMs) || !Number.isFinite(nowMs)) return false;
  return endMs <= nowMs;
}

/**
 * Builds an explicit WIB ISO-8601 timestamp from `YYYY-MM-DD` and `HH:mm`.
 */
export function toWibIso(dateYmd: string, timeHm: string): string {
  return `${dateYmd}T${timeHm}:00+07:00`;
}

/**
 * Extracts `{ date: 'YYYY-MM-DD', time: 'HH:mm' }` in Asia/Jakarta WIB.
 */
export function extractWibDateAndTime(
  iso: string,
): { date: string; time: string } | null {
  const p = parseWibParts(iso);
  if (!p) return null;
  const mm = String(p.month).padStart(2, '0');
  const dd = String(p.day).padStart(2, '0');
  return {
    date: `${p.year}-${mm}-${dd}`,
    time: `${p.hour}:${p.minute}`,
  };
}

export function formatNumberId(value: number): string {
  return new Intl.NumberFormat('id-ID').format(value);
}

export function formatCapacity(count: number): string {
  return `${formatNumberId(count)} orang`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
