'use client';

// PRD Ref: M24, L04, F04; Design Ref: §8.4, §12.4, §12.5, §13
// External/manual schedule create & edit modal representing valid non-AlurRuang bookings.
// Enforces valid external source reference + explicit confirmation checkbox (never fabricates ACC/applicant),
// preserves all user input on 409 fixed-overlap conflict, and handles 409 STALE_VERSION -> M20.

import * as React from 'react';
import { Globe } from 'lucide-react';
import { api, isApiError } from '@/lib/api';
import {
  extractWibDateAndTime,
  toWibIso,
} from '@/lib/ui/date-time';
import {
  AlertBanner,
  Button,
  Checkbox,
  DateTimePicker,
  Select,
  Skeleton,
  Textarea,
  TextInput,
} from '@/components/ui';
import type { Room } from '@/types/domain';
import { useToast } from '../ToastContext';
import {
  OverlayBody,
  OverlayFooter,
  OverlayHeader,
} from '../OverlayHost';
import type {
  ExternalScheduleModalProps,
  OverlayInjectedProps,
} from '../registry';

const EXTERNAL_CATEGORY_PRESETS = [
  'Kegiatan Resmi Universitas',
  'Jadwal Perkuliahan / Akademik',
  'Kerja Sama Eksternal',
  'Agenda Pimpinan / Protokoler',
  'Lainnya',
] as const;

function getDefaultDateWib(): string {
  return extractWibDateAndTime(new Date().toISOString())?.date ?? '2026-12-01';
}

export function ExternalScheduleModal({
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
}: ExternalScheduleModalProps & OverlayInjectedProps) {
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
  const [externalSourceRef, setExternalSourceRef] = React.useState<string>(
    existingEntry?.external_source_ref ?? '',
  );
  const [externalCategory, setExternalCategory] = React.useState<string>(
    existingEntry?.external_category ?? EXTERNAL_CATEGORY_PRESETS[0],
  );
  const [titleInternal, setTitleInternal] = React.useState<string>(
    existingEntry?.title_internal ?? '',
  );
  const [reasonInternal, setReasonInternal] = React.useState<string>(
    existingEntry?.reason_internal ?? '',
  );
  const [sourceConfirmed, setSourceConfirmed] = React.useState<boolean>(isEdit);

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

  const categoryOptions = React.useMemo(() => {
    const opts: Array<{ value: string; label: string }> =
      EXTERNAL_CATEGORY_PRESETS.map((label) => ({
        value: label,
        label,
      }));
    if (
      existingEntry?.external_category &&
      !EXTERNAL_CATEGORY_PRESETS.includes(
        existingEntry.external_category as (typeof EXTERNAL_CATEGORY_PRESETS)[number],
      )
    ) {
      opts.unshift({
        value: existingEntry.external_category,
        label: existingEntry.external_category,
      });
    }
    return opts;
  }, [existingEntry?.external_category]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submittingRef.current || pending) return;

    const errors: Record<string, string> = {};
    if (!roomId) errors.room_id = 'Pilih ruangan terlebih dahulu.';
    if (!dateValue || !startTime || !endTime) {
      errors.schedule = 'Tanggal, jam mulai, dan jam selesai WIB wajib diisi.';
    } else if (startTime >= endTime) {
      errors.schedule = 'Jam selesai harus lebih akhir daripada jam mulai.';
    }
    if (externalSourceRef.trim().length < 3) {
      errors.external_source_ref =
        'Referensi sumber eksternal minimal 3 karakter.';
    }
    if (externalCategory.trim().length < 2) {
      errors.external_category = 'Pilih kategori jadwal eksternal.';
    }
    if (reasonInternal.trim().length < 5) {
      errors.reason_internal =
        'Catatan internal jadwal minimal 5 karakter.';
    }
    if (!sourceConfirmed) {
      errors.source_confirmed =
        'Konfirmasikan bahwa jadwal ini berasal dari sumber eksternal yang sah.';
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
            external_source_ref: externalSourceRef.trim(),
            external_category: externalCategory.trim(),
            title_internal: titleInternal.trim() || undefined,
            reason_internal: reasonInternal.trim(),
            expected_version: existingEntry.version,
          })
        : await api.admin.createExternalSchedule({
            room_id: roomId,
            start_iso: startIso,
            end_iso: endIso,
            external_source_ref: externalSourceRef.trim(),
            external_category: externalCategory.trim(),
            title_internal: titleInternal.trim() || undefined,
            reason_internal: reasonInternal.trim(),
          });

      submittingRef.current = false;
      setPending(false);
      toast({
        tone: 'success',
        title: isEdit
          ? 'Jadwal eksternal diperbarui'
          : 'Jadwal eksternal ditambahkan',
        message:
          'Jadwal eksternal dicatat pada kalender operasional dan ditandai Terpesan pada tampilan publik.',
      });
      onSaved?.(res.data);
      close();
    } catch (err: unknown) {
      submittingRef.current = false;
      setPending(false);

      if (isApiError(err) && err.status === 409 && err.code === 'STALE_VERSION') {
        replace('stale-conflict', {
          title: 'Data jadwal eksternal telah diperbarui',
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

      // Preserve all inputs on 409 CALENDAR_CONFLICT or validation errors
      setSubmitError(
        isApiError(err) || err instanceof Error
          ? err.message
          : 'Jadwal eksternal belum dapat disimpan. Periksa data dan coba lagi.',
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
        title={isEdit ? 'Ubah jadwal eksternal' : 'Tambah jadwal eksternal'}
        description="Catat jadwal resmi non-AlurRuang (mis. SK pimpinan, jadwal akademik, atau kerja sama eksternal) tanpa membuat surat pemohon palsu."
        icon={<Globe className="h-5 w-5 text-[var(--info-fg)]" />}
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
                ? 'Ruangan tidak dapat diubah pada jadwal eksternal yang sudah tersimpan.'
                : 'Menampilkan ruangan aktif dalam cakupan penugasan Anda.'
            }
            error={fieldErrors.room_id || undefined}
          />
        )}

        <DateTimePicker
          label="Tanggal & Waktu Jadwal"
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

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextInput
            label="Referensi Sumber Eksternal"
            required
            value={externalSourceRef}
            onChange={(e) => {
              setExternalSourceRef(e.target.value);
              if (fieldErrors.external_source_ref) {
                setFieldErrors((prev) => ({ ...prev, external_source_ref: '' }));
              }
            }}
            placeholder="Mis. SK-REKTOR-2026/041"
            helperText="Nomor surat/dokumen sumber resmi di luar AlurRuang."
            maxLength={120}
            disabled={pending}
            error={fieldErrors.external_source_ref || undefined}
          />

          <Select
            label="Kategori Jadwal Eksternal"
            required
            value={externalCategory}
            onChange={(e) => {
              setExternalCategory(e.target.value);
              if (fieldErrors.external_category) {
                setFieldErrors((prev) => ({ ...prev, external_category: '' }));
              }
            }}
            options={categoryOptions}
            disabled={pending}
            error={fieldErrors.external_category || undefined}
          />
        </div>

        <TextInput
          label="Judul Internal Jadwal (opsional)"
          value={titleInternal}
          onChange={(e) => setTitleInternal(e.target.value)}
          placeholder="Contoh: Wisuda Periode II / Kuliah Tamu Internasional"
          helperText="Hanya tampil di kalender internal petugas. Pada kalender publik tampil sebagai 'Terpesan'."
          maxLength={160}
          disabled={pending}
        />

        <Textarea
          label="Catatan Internal Sumber Jadwal"
          required
          value={reasonInternal}
          onChange={(e) => {
            setReasonInternal(e.target.value);
            if (fieldErrors.reason_internal) {
              setFieldErrors((prev) => ({ ...prev, reason_internal: '' }));
            }
          }}
          placeholder="Tuliskan unit penyelenggara, penanggung jawab, atau detail dokumen sumber eksternal…"
          helperText="Wajib minimal 5 karakter sebagai catatan audit operasional."
          error={fieldErrors.reason_internal || undefined}
          maxLength={1000}
          showCount
          disabled={pending}
        />

        <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] px-3.5 py-2.5">
          <Checkbox
            label="Saya mengonfirmasi jadwal ini berasal dari sumber eksternal yang sah di luar alur pengajuan AlurRuang (bukan pengganti ACC surat atau data pemohon)."
            checked={sourceConfirmed}
            onCheckedChange={(val) => {
              setSourceConfirmed(val === true);
              if (fieldErrors.source_confirmed) {
                setFieldErrors((prev) => ({ ...prev, source_confirmed: '' }));
              }
            }}
            disabled={pending}
            error={fieldErrors.source_confirmed || undefined}
          />
        </div>

        {submitError ? (
          <AlertBanner
            tone="danger"
            title="Jadwal eksternal tidak dapat disimpan"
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
          pendingLabel="Menyimpan jadwal…"
        >
          {isEdit ? 'Simpan Perubahan' : 'Simpan Jadwal Eksternal'}
        </Button>
      </OverlayFooter>
    </form>
  );
}
