'use client';

// PRD Ref: M15, L04, F04; Design Ref: §8.4, §12.4, §12.5, §13
// Schedule block create/edit modal strictly scoped to operator's assigned buildings/faculty.
// Warns about overlapping pending requests without auto-rejecting them; preserves user input on 409 conflict.

import * as React from 'react';
import { Ban } from 'lucide-react';
import { api, isApiError } from '@/lib/api';
import {
  extractWibDateAndTime,
  intervalsOverlap,
  toWibIso,
} from '@/lib/ui/date-time';
import {
  AlertBanner,
  Button,
  DateTimePicker,
  Select,
  Skeleton,
  Textarea,
  TextInput,
} from '@/components/ui';
import type { CalendarEntry, Room } from '@/types/domain';
import { useToast } from '../ToastContext';
import {
  OverlayBody,
  OverlayFooter,
  OverlayHeader,
} from '../OverlayHost';
import type {
  OverlayInjectedProps,
  ScheduleBlockModalProps,
} from '../registry';

type BlockCategoryValue = NonNullable<CalendarEntry['block_category']>;

function getDefaultDateWib(): string {
  return extractWibDateAndTime(new Date().toISOString())?.date ?? '2026-12-01';
}

export function ScheduleBlockModal({
  roleMode,
  scopeBuildingId,
  scopeFacultyId,
  existingEntry,
  prefill,
  onSaved,
  onStaleConflict,
  close,
  replace,
  setPending,
  pending,
}: ScheduleBlockModalProps & OverlayInjectedProps) {
  const { toast } = useToast();
  const isEdit = Boolean(existingEntry);

  const initialStart = existingEntry
    ? extractWibDateAndTime(existingEntry.start_iso)
    : null;
  const initialEnd = existingEntry
    ? extractWibDateAndTime(existingEntry.end_iso)
    : null;

  const [rooms, setRooms] = React.useState<Room[]>([]);
  const [roomsLoading, setRoomsLoading] = React.useState(true);

  const [roomId, setRoomId] = React.useState<string>(
    existingEntry?.room_id ?? prefill?.roomId ?? '',
  );
  const [dateValue, setDateValue] = React.useState<string>(
    initialStart?.date ?? prefill?.date ?? getDefaultDateWib(),
  );
  const [startTime, setStartTime] = React.useState<string>(
    initialStart?.time ?? prefill?.startTime ?? '08:00',
  );
  const [endTime, setEndTime] = React.useState<string>(
    initialEnd?.time ?? prefill?.endTime ?? '10:00',
  );
  const [blockCategory, setBlockCategory] = React.useState<BlockCategoryValue>(
    existingEntry?.block_category ?? 'MAINTENANCE',
  );
  const [reasonInternal, setReasonInternal] = React.useState<string>(
    existingEntry?.reason_internal ?? '',
  );
  const [reasonPublic, setReasonPublic] = React.useState<string>(
    existingEntry?.reason_public &&
      existingEntry.reason_public !== 'Tidak tersedia'
      ? existingEntry.reason_public
      : '',
  );

  const [affectedPendingCount, setAffectedPendingCount] = React.useState(0);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>(
    {},
  );
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const submittingRef = React.useRef(false);

  // Load scoped rooms
  React.useEffect(() => {
    let cancelled = false;
    setRoomsLoading(true);
    api.admin
      .listRooms({
        building_id: scopeBuildingId || undefined,
        unit_id: scopeFacultyId || undefined,
        status: 'active',
      })
      .then((res) => {
        if (cancelled) return;
        setRooms(res.items);
        setRoomId((prev) => {
          if (existingEntry?.room_id) return existingEntry.room_id;
          if (prev && res.items.some((r) => r.id === prev)) return prev;
          return res.items[0]?.id ?? '';
        });
      })
      .catch(() => {
        if (!cancelled) setRooms([]);
      })
      .finally(() => {
        if (!cancelled) setRoomsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [scopeBuildingId, scopeFacultyId, existingEntry?.room_id]);

  // Check overlapping pending requests for selected room & WIB window
  React.useEffect(() => {
    if (!roomId || !dateValue || !startTime || !endTime || startTime >= endTime) {
      setAffectedPendingCount(0);
      return;
    }
    let cancelled = false;
    const startIso = toWibIso(dateValue, startTime);
    const endIso = toWibIso(dateValue, endTime);

    api.admin
      .getCalendar({
        date_from: `${dateValue}T00:00:00+07:00`,
        date_to: `${dateValue}T23:59:59+07:00`,
        room_id: roomId,
        include_pending: true,
      })
      .then((res) => {
        if (cancelled) return;
        const count = res.pending_items
          .filter((item) =>
            intervalsOverlap(startIso, endIso, item.start_iso, item.end_iso, 0),
          )
          .reduce((sum, item) => sum + item.pending_count, 0);
        setAffectedPendingCount(count);
      })
      .catch(() => {
        if (!cancelled) setAffectedPendingCount(0);
      });

    return () => {
      cancelled = true;
    };
  }, [roomId, dateValue, startTime, endTime]);

  const categoryOptions = React.useMemo(() => {
    const base: Array<{ value: BlockCategoryValue; label: string }> = [
      { value: 'MAINTENANCE', label: 'Pemeliharaan / Perawatan' },
      { value: 'INTERNAL_EVENT', label: 'Kegiatan Internal Kampus' },
      { value: 'OTHER', label: 'Keperluan Operasional Lainnya' },
    ];
    if (roleMode === 'faculty' || existingEntry?.block_category === 'KULIAH') {
      base.splice(1, 0, { value: 'KULIAH', label: 'Jadwal Perkuliahan' });
    }
    return base;
  }, [roleMode, existingEntry?.block_category]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submittingRef.current || pending) return;

    const errors: Record<string, string> = {};
    if (!roomId) errors.room_id = 'Pilih ruangan yang akan diblokir.';
    if (!dateValue || !startTime || !endTime) {
      errors.schedule = 'Tanggal, jam mulai, dan jam selesai WIB wajib diisi.';
    } else if (startTime >= endTime) {
      errors.schedule = 'Jam selesai harus lebih akhir daripada jam mulai.';
    }
    if (reasonInternal.trim().length < 5) {
      errors.reason_internal =
        'Alasan internal blokir wajib diisi minimal 5 karakter.';
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    submittingRef.current = true;
    setFieldErrors({});
    setSubmitError(null);
    setPending(true);

    const startIso = toWibIso(dateValue, startTime);
    const endIso = toWibIso(dateValue, endTime);

    try {
      const res = existingEntry
        ? await api.admin.updateCalendarEntry(existingEntry.id, {
            start_iso: startIso,
            end_iso: endIso,
            block_category: blockCategory,
            reason_internal: reasonInternal.trim(),
            reason_public: reasonPublic.trim() || 'Tidak tersedia',
            expected_version: existingEntry.version,
          })
        : await api.admin.createBlock({
            room_id: roomId,
            start_iso: startIso,
            end_iso: endIso,
            block_category: blockCategory,
            reason_internal: reasonInternal.trim(),
            reason_public: reasonPublic.trim() || undefined,
          });

      submittingRef.current = false;
      setPending(false);
      toast({
        tone: 'success',
        title: isEdit ? 'Blokir jadwal diperbarui' : 'Blokir jadwal disimpan',
        message: 'Slot ruangan telah dikunci sebagai blokir pada kalender WIB.',
      });
      onSaved?.(res.data);
      close();
    } catch (err: unknown) {
      submittingRef.current = false;
      setPending(false);

      if (isApiError(err) && err.status === 409 && err.code === 'STALE_VERSION') {
        replace('stale-conflict', {
          title: 'Data blokir jadwal telah diperbarui',
          message: err.message,
          onReload: async () => {
            await onStaleConflict?.();
          },
          onBack: close,
        });
        return;
      }

      if (isApiError(err) && err.field_errors) {
        setFieldErrors(err.field_errors);
      }

      // On 409 CALENDAR_CONFLICT or other error: keep modal open with all inputs preserved!
      setSubmitError(
        isApiError(err) || err instanceof Error
          ? err.message
          : 'Blokir jadwal belum dapat disimpan. Periksa jadwal dan coba lagi.',
      );
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="flex min-h-0 flex-1 flex-col"
    >
      <OverlayHeader
        title={isEdit ? 'Ubah blokir jadwal' : 'Blokir jadwal ruangan'}
        description={
          isEdit
            ? 'Perbarui rentang waktu atau keterangan blokir operasional.'
            : 'Kunci slot waktu pada ruangan dalam cakupan Anda agar tidak dapat dipesan.'
        }
        icon={<Ban className="h-5 w-5 text-[var(--danger-fg)]" />}
        onClose={close}
        closeDisabled={pending}
      />

      <OverlayBody className="space-y-4">
        {roomsLoading ? (
          <Skeleton className="h-11 w-full" />
        ) : (
          <Select
            label="Ruangan"
            required
            value={roomId}
            disabled={pending || isEdit}
            onChange={(e) => {
              setRoomId(e.target.value);
              if (fieldErrors.room_id) {
                setFieldErrors((prev) => ({ ...prev, room_id: '' }));
              }
            }}
            options={rooms.map((r) => ({
              value: r.id,
              label: `${r.name}${r.building_name ? ` — ${r.building_name}` : ''}`,
            }))}
            placeholder="Pilih ruangan"
            helperText={
              isEdit
                ? 'Ruangan tidak dapat diubah pada blokir yang sudah ada.'
                : 'Hanya menampilkan ruangan aktif dalam cakupan penugasan Anda.'
            }
            error={fieldErrors.room_id || undefined}
          />
        )}

        <DateTimePicker
          label="Tanggal & Waktu Blokir"
          required
          dateValue={dateValue}
          startTimeValue={startTime}
          endTimeValue={endTime}
          onDateChange={(d) => {
            setDateValue(d);
            setSubmitError(null);
            if (fieldErrors.schedule) {
              setFieldErrors((prev) => ({ ...prev, schedule: '' }));
            }
          }}
          onStartTimeChange={(t) => {
            setStartTime(t);
            setSubmitError(null);
            if (fieldErrors.schedule) {
              setFieldErrors((prev) => ({ ...prev, schedule: '' }));
            }
          }}
          onEndTimeChange={(t) => {
            setEndTime(t);
            setSubmitError(null);
            if (fieldErrors.schedule) {
              setFieldErrors((prev) => ({ ...prev, schedule: '' }));
            }
          }}
          disabled={pending}
          error={fieldErrors.schedule || fieldErrors.end_iso || undefined}
        />

        <Select
          label="Kategori Blokir"
          required
          value={blockCategory}
          disabled={pending}
          onChange={(e) => setBlockCategory(e.target.value as BlockCategoryValue)}
          options={categoryOptions}
          error={fieldErrors.block_category || undefined}
        />

        <Textarea
          label="Alasan Internal (wajib, khusus petugas)"
          required
          value={reasonInternal}
          onChange={(e) => {
            setReasonInternal(e.target.value);
            if (fieldErrors.reason_internal) {
              setFieldErrors((prev) => ({ ...prev, reason_internal: '' }));
            }
          }}
          placeholder="Contoh: Perawatan berkala sistem pendingin udara dan pengecekan audio ruangan."
          helperText="Minimal 5 karakter. Dicatat pada riwayat audit dan hanya terlihat oleh petugas."
          error={fieldErrors.reason_internal || undefined}
          maxLength={1000}
          showCount
          disabled={pending}
        />

        <TextInput
          label="Label Publik Aman (opsional)"
          value={reasonPublic}
          onChange={(e) => setReasonPublic(e.target.value)}
          placeholder="Contoh: Pemeliharaan ruangan"
          helperText="Ditampilkan pada kalender publik tanpa data pribadi pemohon. Kosongkan untuk menampilkan 'Tidak tersedia'."
          maxLength={200}
          disabled={pending}
        />

        {affectedPendingCount > 0 ? (
          <AlertBanner
            tone="warning"
            title={`${affectedPendingCount} pengajuan menunggu beririsan dengan jadwal blokir ini`}
            description="Menyimpan blokir ini tidak menolak pengajuan tersebut secara otomatis. Pengajuan yang terdampak akan ditandai sebagai bentrok (slot tidak tersedia) untuk ditindaklanjuti atau ditawarkan alternatif."
          />
        ) : null}

        {submitError ? (
          <AlertBanner
            tone="danger"
            title="Blokir jadwal tidak dapat disimpan"
            description={submitError}
          />
        ) : null}
      </OverlayBody>

      <OverlayFooter>
        <Button variant="secondary" onClick={close} disabled={pending}>
          Batal
        </Button>
        <Button
          type="submit"
          variant="primary"
          pending={pending}
          disabled={roomsLoading || rooms.length === 0}
          pendingLabel="Menyimpan blokir…"
        >
          {isEdit ? 'Simpan Perubahan' : 'Simpan Blokir'}
        </Button>
      </OverlayFooter>
    </form>
  );
}
