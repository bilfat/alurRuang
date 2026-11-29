'use client';

// PRD Ref: M18, L11, F11, B08; Design Ref: §9, §13, §14.1
// Send Alternative Offer modal: sends an offer for ONE request with >=1 feasible options,
// before/after comparison, approval-impact disclosure, WIB expiry picker (default +24h),
// optional public note, explicit replacement confirmation when an OPEN offer exists,
// violet offer styling (never green confirmed), and 409 STALE_VERSION -> M20 handling.

import * as React from 'react';
import { CalendarPlus, Send } from 'lucide-react';
import { api, isApiError } from '@/lib/api';
import {
  extractWibDateAndTime,
  formatCapacity,
  formatWibDateTime,
  formatWibInterval,
  toWibIso,
} from '@/lib/ui/date-time';
import {
  AlertBanner,
  Button,
  Checkbox,
  DateTimePicker,
  Select,
  Textarea,
  ToneBadge,
} from '@/components/ui';
import { useToast } from '../ToastContext';
import {
  OverlayBody,
  OverlayFooter,
  OverlayHeader,
} from '../OverlayHost';
import type {
  OverlayInjectedProps,
  SendOfferModalProps,
} from '../registry';
import {
  getApprovalImpactDescription,
  getApprovalImpactLabel,
  OFFER_EXPIRY_PRESETS,
} from '@/components/conflicts/conflict-helpers';

const FULL_DAY_TIME_SLOTS: string[] = Array.from({ length: 48 }, (_, i) => {
  const totalMinutes = i * 30;
  const hh = String(Math.floor(totalMinutes / 60)).padStart(2, '0');
  const mm = String(totalMinutes % 60).padStart(2, '0');
  return `${hh}:${mm}`;
});

export function SendOfferModal({
  applicationId,
  applicationRef,
  eventName,
  participantCount,
  beforeSummary,
  draftOptions,
  hasExistingOpenOffer = false,
  existingOpenOfferSummary,
  optimizationJobId,
  expectedInputVersion,
  defaultNotePublic = '',
  defaultExpiryHours = 24,
  onOfferSent,
  onStaleConflict,
  close,
  replace,
  setPending,
  pending,
}: SendOfferModalProps & OverlayInjectedProps) {
  const { toast } = useToast();
  const submittingRef = React.useRef(false);

  const [selectedOptionIds, setSelectedOptionIds] = React.useState<string[]>(
    () => draftOptions.map((o) => o.id),
  );
  const [expiryPreset, setExpiryPreset] = React.useState<string>(() => {
    const presetStr = String(defaultExpiryHours);
    return ['12', '24', '48', '72'].includes(presetStr) ? presetStr : '24';
  });

  const defaultCustomExpiry = React.useMemo(() => {
    const targetMs =
      Date.now() + Math.max(1, defaultExpiryHours) * 60 * 60 * 1000;
    const stepMs = 30 * 60 * 1000;
    const snappedIso = new Date(
      Math.ceil(targetMs / stepMs) * stepMs,
    ).toISOString();
    return extractWibDateAndTime(snappedIso) ?? { date: '', time: '12:00' };
  }, [defaultExpiryHours]);

  const [customDate, setCustomDate] = React.useState(defaultCustomExpiry.date);
  const [customTime, setCustomTime] = React.useState(defaultCustomExpiry.time);
  const [notePublic, setNotePublic] = React.useState(defaultNotePublic);
  const [confirmReplaceOpenOffer, setConfirmReplaceOpenOffer] =
    React.useState(false);

  const [optionError, setOptionError] = React.useState<string | null>(null);
  const [expiryError, setExpiryError] = React.useState<string | null>(null);
  const [replaceError, setReplaceError] = React.useState<string | null>(null);
  const [submitError, setSubmitError] = React.useState<string | null>(null);

  const computedExpiryInfo = React.useMemo(() => {
    if (expiryPreset !== 'custom') {
      const hours = Number(expiryPreset) || 24;
      const iso = new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
      return { valid: true, hours, iso };
    }
    if (!customDate || !customTime) {
      return { valid: false, hours: 24, iso: '' };
    }
    const iso = toWibIso(customDate, customTime);
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms) || ms <= Date.now()) {
      return { valid: false, hours: 0, iso };
    }
    const hours = Math.max(1, Math.ceil((ms - Date.now()) / (60 * 60 * 1000)));
    return { valid: true, hours, iso };
  }, [expiryPreset, customDate, customTime]);

  const toggleOption = (optId: string, checked: boolean) => {
    setSelectedOptionIds((prev) => {
      if (checked) return prev.includes(optId) ? prev : [...prev, optId];
      return prev.filter((id) => id !== optId);
    });
    if (optionError) setOptionError(null);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submittingRef.current || pending) return;

    const chosenOptions = draftOptions.filter((o) =>
      selectedOptionIds.includes(o.id),
    );
    if (chosenOptions.length === 0) {
      setOptionError('Pilih minimal satu opsi alternatif untuk dikirimkan.');
      return;
    }

    if (!computedExpiryInfo.valid) {
      setExpiryError(
        'Tentukan batas waktu kedaluwarsa WIB di masa mendatang.',
      );
      return;
    }

    if (hasExistingOpenOffer && !confirmReplaceOpenOffer) {
      setReplaceError(
        'Konfirmasikan penggantian penawaran aktif sebelumnya sebelum mengirim.',
      );
      return;
    }

    submittingRef.current = true;
    setOptionError(null);
    setExpiryError(null);
    setReplaceError(null);
    setSubmitError(null);
    setPending(true);

    try {
      const res = await api.admin.createOffer({
        application_id: applicationId,
        options: chosenOptions.map((opt) => ({
          room_id: opt.roomId,
          start_iso: opt.startIso,
          end_iso: opt.endIso,
          summary_note: opt.summaryNote,
        })),
        expires_in_hours: computedExpiryInfo.hours,
        ...(expiryPreset === 'custom'
          ? { expires_at: computedExpiryInfo.iso }
          : {}),
        note_public: notePublic.trim() || undefined,
        optimization_job_id: optimizationJobId,
        expected_input_version: expectedInputVersion,
      });

      submittingRef.current = false;
      setPending(false);

      toast({
        tone: 'info',
        title: 'Penawaran alternatif terkirim',
        message: `Penawaran untuk ${applicationRef} berlaku hingga ${formatWibDateTime(res.data.expires_at)}.`,
      });
      await onOfferSent?.(res.data);
      close();
    } catch (err: unknown) {
      submittingRef.current = false;
      setPending(false);

      if (
        isApiError(err) &&
        err.status === 409 &&
        err.code === 'STALE_VERSION'
      ) {
        replace('stale-conflict', {
          title: 'Data konflik atau jadwal telah berubah',
          message: err.message,
          deltaItems: [
            {
              label: 'Pengajuan',
              before: `${applicationRef} · Versi input ${expectedInputVersion ?? '—'}`,
              after: 'Data konflik atau jadwal telah diperbarui',
            },
          ],
          reloadLabel: 'Muat Data Terbaru',
          onReload: async () => {
            await onStaleConflict?.();
          },
          onBack: close,
        });
        return;
      }

      setSubmitError(
        isApiError(err) || err instanceof Error
          ? err.message
          : 'Penawaran alternatif belum dapat dikirim. Silakan coba lagi.',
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
        title="Kirim penawaran alternatif"
        description={`${applicationRef} · ${eventName} (${formatCapacity(participantCount)})`}
        icon={
          <CalendarPlus
            className="h-5 w-5 text-[var(--offer-fg)]"
            aria-hidden="true"
          />
        }
        onClose={close}
        closeDisabled={pending}
      />

      <OverlayBody className="space-y-5">
        {/* Violet offer disclosure — never green confirmed */}
        <div className="rounded-[var(--radius-md)] border border-[var(--offer-border)]/35 bg-[var(--offer-bg)] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <ToneBadge
              tone="offer"
              icon="CalendarPlus"
              label="Alternatif tersedia (belum terkonfirmasi)"
            />
            <span className="mono-ref text-[var(--offer-fg)]">
              {applicationRef}
            </span>
          </div>
          <p className="mt-2 mb-0 text-[13px] leading-[20px] text-[var(--text-primary)]">
            Mengirim penawaran tidak mengunci ruangan atau mengonfirmasi
            booking. Pemohon harus meninjau dan memilih opsi sebelum batas
            waktu WIB berakhir.
          </p>
        </div>

        {/* Replacement confirmation when prior OPEN offer exists */}
        {hasExistingOpenOffer ? (
          <div className="space-y-2">
            <AlertBanner
              tone="warning"
              title="Pengajuan ini sudah memiliki penawaran alternatif aktif"
              description={
                existingOpenOfferSummary
                  ? `Penawaran sebelumnya (${existingOpenOfferSummary}) akan otomatis dibatalkan (tidak berlaku) saat penawaran baru dikirim.`
                  : 'Mengirim penawaran baru akan menggantikan dan membatalkan penawaran aktif sebelumnya.'
              }
            />
            <Checkbox
              label="Saya memahami bahwa mengirim penawaran baru akan menggantikan dan membatalkan penawaran aktif sebelumnya."
              checked={confirmReplaceOpenOffer}
              onCheckedChange={(val) => {
                setConfirmReplaceOpenOffer(val === true);
                if (replaceError) setReplaceError(null);
              }}
              error={replaceError ?? undefined}
              disabled={pending}
            />
          </div>
        ) : null}

        {/* Before vs After comparison */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="min-w-0 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-3.5">
            <p className="text-[12px] font-semibold text-[var(--text-secondary)]">
              Jadwal asal pengajuan
            </p>
            <p className="mt-1 text-[14px] font-semibold text-[var(--text-primary)]">
              {beforeSummary.roomName}
            </p>
            <p className="text-[13px] text-[var(--text-secondary)]">
              {beforeSummary.buildingName}
            </p>
            <p className="tabular mt-1 text-[13px] font-medium text-[var(--text-primary)]">
              {formatWibInterval(beforeSummary.startIso, beforeSummary.endIso)}
            </p>
          </div>

          <div className="min-w-0 space-y-2">
            <p className="text-[12px] font-semibold text-[var(--offer-fg)]">
              Opsi alternatif yang ditawarkan ({draftOptions.length})
            </p>
            <div className="space-y-2">
              {draftOptions.map((opt) => {
                const isSelected = selectedOptionIds.includes(opt.id);
                return (
                  <div
                    key={opt.id}
                    className={[
                      'rounded-[var(--radius-md)] border p-3 transition-colors',
                      isSelected
                        ? 'border-[var(--offer-border)]/45 bg-[var(--offer-bg)]/50'
                        : 'border-[var(--border-subtle)] bg-[var(--surface)]',
                    ].join(' ')}
                  >
                    {draftOptions.length > 1 ? (
                      <Checkbox
                        label={`${opt.roomName} · ${opt.buildingName}`}
                        description={formatWibInterval(opt.startIso, opt.endIso)}
                        checked={isSelected}
                        onCheckedChange={(val) =>
                          toggleOption(opt.id, val === true)
                        }
                        disabled={pending}
                      />
                    ) : (
                      <div className="space-y-1">
                        <p className="text-[14px] font-semibold text-[var(--text-primary)]">
                          {opt.roomName}
                        </p>
                        <p className="text-[13px] text-[var(--text-secondary)]">
                          {opt.buildingName}
                        </p>
                        <p className="tabular text-[13px] font-medium text-[var(--text-primary)]">
                          {formatWibInterval(opt.startIso, opt.endIso)}
                        </p>
                      </div>
                    )}

                    <div className="mt-2 space-y-1 border-t border-[var(--border-subtle)] pt-2 text-[12px] leading-[18px] text-[var(--text-secondary)]">
                      <p className="font-semibold text-[var(--text-primary)]">
                        Dampak persetujuan:{' '}
                        {getApprovalImpactLabel(opt.approvalImpact)}
                      </p>
                      <p>
                        {opt.approvalImpactSummary ||
                          getApprovalImpactDescription(
                            opt.approvalImpact,
                            opt.facilityType,
                          )}
                      </p>
                      {opt.constraintNotes && opt.constraintNotes.length > 0 ? (
                        <p className="text-[var(--success-fg)]">
                          {opt.constraintNotes.join(' · ')}
                        </p>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
            {optionError ? (
              <p
                role="alert"
                className="text-[13px] font-medium text-[var(--danger-fg)]"
              >
                {optionError}
              </p>
            ) : null}
          </div>
        </div>

        {/* WIB Expiry picker */}
        <div className="space-y-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-3.5">
          <Select
            label="Masa berlaku penawaran (WIB)"
            required
            value={expiryPreset}
            onChange={(e) => {
              setExpiryPreset(e.target.value);
              if (expiryError) setExpiryError(null);
            }}
            disabled={pending}
            options={OFFER_EXPIRY_PRESETS.map((p) => ({
              value: p.value,
              label: p.label,
            }))}
            helperText={
              computedExpiryInfo.valid
                ? `Kedaluwarsa otomatis pada ${formatWibDateTime(computedExpiryInfo.iso)}`
                : undefined
            }
          />

          {expiryPreset === 'custom' ? (
            <DateTimePicker
              label="Tentukan batas waktu kedaluwarsa (WIB)"
              required
              dateValue={customDate}
              startTimeValue={customTime}
              timeOptions={FULL_DAY_TIME_SLOTS}
              onDateChange={(val) => {
                setCustomDate(val);
                if (expiryError) setExpiryError(null);
              }}
              onStartTimeChange={(val) => {
                setCustomTime(val);
                if (expiryError) setExpiryError(null);
              }}
              disabled={pending}
              error={expiryError ?? undefined}
            />
          ) : expiryError ? (
            <p
              role="alert"
              className="text-[13px] font-medium text-[var(--danger-fg)]"
            >
              {expiryError}
            </p>
          ) : null}
        </div>

        <Textarea
          label="Pesan publik untuk pemohon (opsional)"
          value={notePublic}
          onChange={(e) => setNotePublic(e.target.value)}
          placeholder="Contoh: Jadwal asal terisi kegiatan lain. Kami menyediakan alternatif ruangan/waktu yang siap dipilih sebelum batas waktu berakhir."
          helperText="Ditampilkan kepada pemohon pada halaman detail pengajuan dan daftar alternatif."
          maxLength={600}
          showCount
          disabled={pending}
        />

        {submitError ? (
          <AlertBanner
            tone="danger"
            title="Penawaran alternatif gagal dikirim"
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
          pendingLabel="Mengirim penawaran…"
          leadingIcon={<Send className="h-4 w-4" />}
        >
          Kirim Penawaran
        </Button>
      </OverlayFooter>
    </form>
  );
}
