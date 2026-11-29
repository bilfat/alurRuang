'use client';

// PRD Ref: M38, D03, L03, F03, B11; Design Ref: §13, §16.2
// Controlled reissue of one-time guest access code after offline verification:
// revokes previous guest tokens/sessions immediately and displays the new code once.

import * as React from 'react';
import { Check, Copy, KeyRound, ShieldAlert } from 'lucide-react';
import { api, isApiError } from '@/lib/api';
import { copyTextSafely } from '@/components/applications/applicant-helpers';
import {
  AlertBanner,
  Button,
  Checkbox,
  Select,
  Textarea,
} from '@/components/ui';
import { useToast } from '../ToastContext';
import {
  OverlayBody,
  OverlayFooter,
  OverlayHeader,
} from '../OverlayHost';
import type {
  OverlayInjectedProps,
  ReissueGuestAccessModalProps,
} from '../registry';

const VERIFICATION_METHOD_OPTIONS = [
  {
    value: 'VERIFIKASI_TATAP_MUKA',
    label: 'Verifikasi tatap muka di loket unit',
  },
  {
    value: 'VERIFIKASI_EMAIL_RESMI',
    label: 'Konfirmasi melalui email resmi pemohon',
  },
  {
    value: 'VERIFIKASI_TELEPON_KONTAK',
    label: 'Konfirmasi melalui nomor kontak terdaftar',
  },
  {
    value: 'VERIFIKASI_SURAT_TUGAS',
    label: 'Konfirmasi pengurus organisasi atau unit terdaftar',
  },
];

export function ReissueGuestAccessModal({
  applicationId,
  reference,
  eventName,
  applicantName,
  version,
  onReissued,
  onStaleConflict,
  close,
  replace,
  setPending,
  pending,
}: ReissueGuestAccessModalProps & OverlayInjectedProps) {
  const { toast } = useToast();
  const [verificationMethod, setVerificationMethod] = React.useState(
    VERIFICATION_METHOD_OPTIONS[0]!.value,
  );
  const [reason, setReason] = React.useState('');
  const [verifiedConfirmed, setVerifiedConfirmed] = React.useState(false);
  const [reasonError, setReasonError] = React.useState<string | null>(null);
  const [confirmError, setConfirmError] = React.useState<string | null>(null);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [issuedResult, setIssuedResult] = React.useState<{
    application_id: string;
    reference: string;
    guest_access_code: string;
    version: number;
  } | null>(null);
  const [copied, setCopied] = React.useState(false);
  const submittingRef = React.useRef(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submittingRef.current || pending) return;

    const cleanedReason = reason.trim();
    let hasError = false;

    if (cleanedReason.length < 5) {
      setReasonError(
        'Alasan penerbitan ulang akses wajib diisi minimal 5 karakter.',
      );
      hasError = true;
    }
    if (!verifiedConfirmed) {
      setConfirmError(
        'Konfirmasikan bahwa verifikasi identitas pemohon secara offline telah selesai.',
      );
      hasError = true;
    }
    if (hasError) return;

    submittingRef.current = true;
    setReasonError(null);
    setConfirmError(null);
    setSubmitError(null);
    setPending(true);

    try {
      const result = await api.admin.reissueGuestAccess(applicationId, {
        expected_version: version,
        reason: cleanedReason,
        verification_method: verificationMethod,
        verified_confirmed: true,
      });

      submittingRef.current = false;
      setPending(false);
      setIssuedResult(result);
      toast({
        tone: 'info',
        title: 'Kode akses baru diterbitkan',
        message:
          'Kode akses dan sesi tamu sebelumnya telah dicabut secara otomatis.',
      });
      onReissued?.(result);
    } catch (err: unknown) {
      submittingRef.current = false;
      setPending(false);

      if (isApiError(err) && err.status === 409 && err.code === 'STALE_VERSION') {
        replace('stale-conflict', {
          title: 'Data pengajuan telah diperbarui',
          message: err.message,
          deltaItems: [
            {
              label: 'Referensi',
              before: `${reference} (v${version})`,
              after: 'Versi terbaru tersedia',
            },
          ],
          onReload: async () => {
            await onStaleConflict?.();
          },
          onBack: close,
        });
        return;
      }

      if (isApiError(err) && err.field_errors) {
        if (err.field_errors.reason) setReasonError(err.field_errors.reason);
        if (err.field_errors.verified_confirmed) {
          setConfirmError(err.field_errors.verified_confirmed);
        }
      }

      setSubmitError(
        isApiError(err) || err instanceof Error
          ? err.message
          : 'Penerbitan ulang kode akses belum berhasil diproses.',
      );
    }
  };

  const handleCopyCode = async () => {
    if (!issuedResult) return;
    const ok = await copyTextSafely(issuedResult.guest_access_code);
    if (ok) {
      setCopied(true);
      toast({
        tone: 'success',
        title: 'Kode akses disalin',
        message: 'Sampaikan kode akses baru kepada pemohon melalui saluran aman.',
      });
      window.setTimeout(() => setCopied(false), 2500);
    } else {
      toast({
        tone: 'warning',
        title: 'Salin manual',
        message: 'Pilih teks kode akses secara manual untuk menyalinnya.',
      });
    }
  };

  if (issuedResult) {
    return (
      <>
        <OverlayHeader
          title="Kode akses baru berhasil diterbitkan"
          description={`Referensi ${issuedResult.reference} · Versi v${issuedResult.version}`}
          icon={<KeyRound className="h-5 w-5 text-[var(--info-fg)]" />}
          onClose={close}
        />

        <OverlayBody className="space-y-4">
          <AlertBanner
            tone="warning"
            title="Kode dan sesi tamu sebelumnya telah dicabut"
            description="Kode akses lama serta seluruh sesi tamu aktif untuk pengajuan ini otomatis tidak berlaku lagi. Kode baru di bawah ini hanya ditampilkan satu kali — sampaikan langsung kepada pemohon yang terverifikasi."
          />

          <div className="space-y-2 rounded-[var(--radius-lg)] border border-[var(--border-control)] bg-[var(--slate-50)] p-4">
            <p className="text-[12px] font-semibold text-[var(--text-secondary)]">
              Kode Akses Privat Satu Kali (Pemohon)
            </p>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <code
                data-testid="reissued-guest-code"
                className="mono-ref min-w-0 flex-1 break-all rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-2.5 text-[14px] font-semibold text-[var(--text-primary)] select-all"
              >
                {issuedResult.guest_access_code}
              </code>
              <Button
                variant="secondary"
                size="md"
                leadingIcon={
                  copied ? (
                    <Check className="h-4 w-4 text-[var(--success-fg)]" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )
                }
                onClick={handleCopyCode}
              >
                {copied ? 'Tersalin' : 'Salin Kode'}
              </Button>
            </div>
          </div>
        </OverlayBody>

        <OverlayFooter>
          <Button variant="primary" onClick={close}>
            Selesai & Tutup
          </Button>
        </OverlayFooter>
      </>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="flex min-h-0 flex-1 flex-col"
    >
      <OverlayHeader
        title="Terbitkan ulang kode akses pemohon"
        description={`Referensi ${reference} · Versi v${version}`}
        icon={<ShieldAlert className="h-5 w-5 text-[var(--warning-fg)]" />}
        onClose={close}
        closeDisabled={pending}
      />

      <OverlayBody className="space-y-4">
        <AlertBanner
          tone="warning"
          title="Sesi dan kode akses sebelumnya akan segera dicabut"
          description="Menerbitkan ulang kode akses akan membatalkan kode akses privat lama dan menutup sesi tamu aktif pemohon. Lakukan hanya setelah verifikasi identitas offline selesai."
        />

        <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-3.5 text-[13px]">
          <p className="mono-ref font-semibold text-[var(--text-primary)]">
            {reference}
          </p>
          <p className="mt-1 font-medium text-[var(--text-primary)]">
            {eventName}
          </p>
          <p className="mt-0.5 text-[var(--text-secondary)]">
            Pemohon: {applicantName}
          </p>
        </div>

        <Select
          label="Metode verifikasi offline"
          required
          value={verificationMethod}
          onChange={(e) => setVerificationMethod(e.target.value)}
          options={VERIFICATION_METHOD_OPTIONS}
          helperText="Pilih kategori verifikasi non-sensitif yang telah dilakukan. Jangan mengunggah foto KTP/KTM."
          disabled={pending}
        />

        <Textarea
          label="Alasan penerbitan ulang akses"
          required
          value={reason}
          onChange={(e) => {
            setReason(e.target.value);
            if (reasonError) setReasonError(null);
          }}
          placeholder="Contoh: Pemohon kehilangan tautan/kode akses setelah berganti perangkat dan telah diverifikasi langsung di loket."
          helperText="Wajib minimal 5 karakter. Tercatat dalam audit log sistem."
          error={reasonError ?? undefined}
          maxLength={500}
          showCount
          disabled={pending}
        />

        <Checkbox
          label="Saya memastikan verifikasi identitas pemohon secara offline telah selesai dilakukan."
          description="Tanpa menyimpan atau mengunggah salinan dokumen identitas sensitif."
          checked={verifiedConfirmed}
          onCheckedChange={(val) => {
            setVerifiedConfirmed(val === true);
            if (confirmError) setConfirmError(null);
          }}
          error={confirmError ?? undefined}
          required
          disabled={pending}
        />

        {submitError ? (
          <AlertBanner
            tone="danger"
            title="Penerbitan ulang belum berhasil"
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
          pendingLabel="Menerbitkan ulang…"
        >
          Terbitkan Ulang
        </Button>
      </OverlayFooter>
    </form>
  );
}
