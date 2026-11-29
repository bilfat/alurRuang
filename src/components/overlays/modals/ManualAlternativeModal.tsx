'use client';

// PRD Ref: M33, L11, F11, B08; Design Ref: §13, §14.1
// Manual alternative candidate modal: selects one actionable request, target room within scope,
// WIB date + interval, validates against real availability/policy/fixed-occupancy engine,
// shows inline constraint violations on failure, or swaps cleanly via replace('send-offer') on feasible.

import * as React from 'react';
import { CalendarPlus } from 'lucide-react';
import { api, isApiError } from '@/lib/api';
import {
  extractWibDateAndTime,
  formatCapacity,
  formatWibInterval,
  toWibIso,
} from '@/lib/ui/date-time';
import {
  AlertBanner,
  Button,
  DateTimePicker,
  Select,
  Textarea,
} from '@/components/ui';
import {
  OverlayBody,
  OverlayFooter,
  OverlayHeader,
} from '../OverlayHost';
import type {
  ManualAlternativeModalProps,
  OverlayInjectedProps,
} from '../registry';

export function ManualAlternativeModal({
  conflictGroupId,
  inputVersion,
  actionableRequests,
  initialRequestId,
  scopedRooms,
  defaultExpiryHours = 24,
  onOfferSent,
  onStaleConflict,
  close,
  replace,
  setPending,
  pending,
}: ManualAlternativeModalProps & OverlayInjectedProps) {
  const submittingRef = React.useRef(false);

  const defaultReq =
    actionableRequests.find((r) => r.id === initialRequestId) ??
    actionableRequests[0];

  const [selectedRequestId, setSelectedRequestId] = React.useState(
    defaultReq?.id ?? '',
  );
  const [targetRoomId, setTargetRoomId] = React.useState(() => {
    if (!defaultReq) return scopedRooms[0]?.id ?? '';
    const otherRoom = scopedRooms.find((r) => r.id !== defaultReq.roomId);
    return otherRoom?.id ?? scopedRooms[0]?.id ?? defaultReq.roomId;
  });

  const initialStart = defaultReq
    ? extractWibDateAndTime(defaultReq.startIso)
    : null;
  const initialEnd = defaultReq
    ? extractWibDateAndTime(defaultReq.endIso)
    : null;

  const [dateValue, setDateValue] = React.useState(initialStart?.date ?? '');
  const [startTimeValue, setStartTimeValue] = React.useState(
    initialStart?.time ?? '09:00',
  );
  const [endTimeValue, setEndTimeValue] = React.useState(
    initialEnd?.time ?? '12:00',
  );
  const [reasonNote, setReasonNote] = React.useState('');
  const [fieldError, setFieldError] = React.useState<string | null>(null);
  const [violations, setViolations] = React.useState<string[]>([]);
  const [submitError, setSubmitError] = React.useState<string | null>(null);

  const activeReq = React.useMemo(
    () => actionableRequests.find((r) => r.id === selectedRequestId) ?? null,
    [actionableRequests, selectedRequestId],
  );

  const handleRequestChange = (nextReqId: string) => {
    setSelectedRequestId(nextReqId);
    setViolations([]);
    setFieldError(null);
    setSubmitError(null);
    const req = actionableRequests.find((r) => r.id === nextReqId);
    if (req) {
      const s = extractWibDateAndTime(req.startIso);
      const e = extractWibDateAndTime(req.endIso);
      if (s) {
        setDateValue(s.date);
        setStartTimeValue(s.time);
      }
      if (e) {
        setEndTimeValue(e.time);
      }
    }
  };

  const handleValidate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submittingRef.current || pending) return;

    if (!activeReq) {
      setFieldError('Pilih pengajuan yang akan dicarikan alternatif.');
      return;
    }
    if (!targetRoomId) {
      setFieldError('Pilih ruangan kandidat tujuan.');
      return;
    }
    if (!dateValue || !startTimeValue || !endTimeValue) {
      setFieldError('Lengkapi tanggal serta jam mulai dan selesai WIB.');
      return;
    }
    if (startTimeValue >= endTimeValue) {
      setFieldError('Jam selesai WIB harus lebih akhir daripada jam mulai.');
      return;
    }

    const targetStartIso = toWibIso(dateValue, startTimeValue);
    const targetEndIso = toWibIso(dateValue, endTimeValue);

    submittingRef.current = true;
    setFieldError(null);
    setViolations([]);
    setSubmitError(null);
    setPending(true);

    try {
      const preview = await api.admin.validateManualAlternative({
        application_id: activeReq.id,
        target_room_id: targetRoomId,
        target_start_iso: targetStartIso,
        target_end_iso: targetEndIso,
      });

      submittingRef.current = false;
      setPending(false);

      if (!preview.feasible) {
        setViolations(
          preview.validation_errors.length > 0
            ? preview.validation_errors
            : [
                'Kandidat ruangan atau slot waktu tidak memenuhi batasan ketersediaan saat ini.',
              ],
        );
        return;
      }

      // Clean non-stacking swap to SendOfferModal with the validated candidate
      replace('send-offer', {
        applicationId: activeReq.id,
        applicationRef: activeReq.reference,
        eventName: activeReq.eventName,
        participantCount: activeReq.participantCount,
        beforeSummary: {
          roomName: preview.before.room_name,
          buildingName: preview.before.building_name,
          startIso: preview.before.start_iso,
          endIso: preview.before.end_iso,
        },
        draftOptions: [
          {
            id: `manual_${conflictGroupId}_${preview.after.room_id}`,
            roomId: preview.after.room_id,
            roomName: preview.after.room_name,
            buildingName: preview.after.building_name,
            facilityType: preview.after.facility_type,
            startIso: preview.after.start_iso,
            endIso: preview.after.end_iso,
            approvalImpact: preview.approval_impact,
            approvalImpactSummary: preview.approval_impact_summary,
            documentImpacts: preview.document_impacts.map((d) => ({
              filename: d.filename,
              label: d.label,
              impact: d.impact,
              note: d.note,
            })),
            constraintNotes: [
              'Kapasitas, fasilitas wajib, jam buka, dan ketersediaan slot tervalidasi',
            ],
            summaryNote: reasonNote.trim() || undefined,
          },
        ],
        hasExistingOpenOffer: activeReq.hasOpenOffer,
        existingOpenOfferSummary: activeReq.openOfferSummary,
        expectedInputVersion: inputVersion,
        defaultNotePublic: reasonNote.trim() || undefined,
        defaultExpiryHours,
        onOfferSent,
        onStaleConflict,
      });
    } catch (err: unknown) {
      submittingRef.current = false;
      setPending(false);
      setSubmitError(
        isApiError(err) || err instanceof Error
          ? err.message
          : 'Validasi kandidat alternatif belum dapat diselesaikan.',
      );
    }
  };

  return (
    <form
      onSubmit={handleValidate}
      noValidate
      className="flex min-h-0 flex-1 flex-col"
    >
      <OverlayHeader
        title="Alternatif jadwal manual"
        description="Uji kelayakan ruangan dan slot waktu WIB dalam cakupan Anda sebelum menyiapkan penawaran."
        icon={
          <CalendarPlus
            className="h-5 w-5 text-[var(--offer-fg)]"
            aria-hidden="true"
          />
        }
        onClose={close}
        closeDisabled={pending}
      />

      <OverlayBody className="space-y-4">
        <Select
          label="Pengajuan yang dipulihkan"
          required
          value={selectedRequestId}
          onChange={(e) => handleRequestChange(e.target.value)}
          disabled={pending}
          options={actionableRequests.map((r) => ({
            value: r.id,
            label: `${r.reference} — ${r.eventName} (${r.participantCount} orang)`,
          }))}
        />

        {activeReq ? (
          <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-3 text-[13px]">
            <p className="font-semibold text-[var(--text-primary)]">
              Jadwal asal saat ini
            </p>
            <p className="mt-1 text-[var(--text-secondary)]">
              {activeReq.roomName} · {activeReq.buildingName}
            </p>
            <p className="tabular mt-0.5 font-medium text-[var(--text-primary)]">
              {formatWibInterval(activeReq.startIso, activeReq.endIso)} ·{' '}
              {formatCapacity(activeReq.participantCount)}
            </p>
          </div>
        ) : null}

        <Select
          label="Ruangan kandidat tujuan"
          required
          value={targetRoomId}
          onChange={(e) => {
            setTargetRoomId(e.target.value);
            setViolations([]);
            setFieldError(null);
          }}
          disabled={pending}
          options={scopedRooms.map((r) => ({
            value: r.id,
            label: `${r.code} · ${r.name} — ${r.buildingName} (Kap. ${r.capacity})`,
          }))}
        />

        <DateTimePicker
          label="Slot waktu kandidat (WIB)"
          required
          dateValue={dateValue}
          startTimeValue={startTimeValue}
          endTimeValue={endTimeValue}
          onDateChange={(val) => {
            setDateValue(val);
            setViolations([]);
            setFieldError(null);
          }}
          onStartTimeChange={(val) => {
            setStartTimeValue(val);
            setViolations([]);
            setFieldError(null);
          }}
          onEndTimeChange={(val) => {
            setEndTimeValue(val);
            setViolations([]);
            setFieldError(null);
          }}
          disabled={pending}
          error={fieldError ?? undefined}
        />

        <Textarea
          label="Alasan atau catatan kandidat (opsional)"
          value={reasonNote}
          onChange={(e) => setReasonNote(e.target.value)}
          placeholder="Contoh: Kapasitas dan tata suara sesuai untuk jumlah peserta, serta bebas bentrok jadwal tetap."
          helperText="Catatan ini dapat diteruskan ke draf penawaran alternatif jika kandidat memenuhi syarat."
          maxLength={500}
          showCount
          disabled={pending}
        />

        {violations.length > 0 ? (
          <AlertBanner
            tone="danger"
            title="Kandidat tidak memenuhi syarat ketersediaan"
            description={
              <ul className="mt-1 list-disc space-y-1 pl-4 text-[13px]">
                {violations.map((msg, idx) => (
                  <li key={idx}>{msg}</li>
                ))}
              </ul>
            }
          />
        ) : null}

        {submitError ? (
          <AlertBanner
            tone="danger"
            title="Validasi gagal diproses"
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
          pendingLabel="Memvalidasi kandidat…"
        >
          Validasi Kandidat
        </Button>
      </OverlayFooter>
    </form>
  );
}
