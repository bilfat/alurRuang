'use client';

// PRD Ref: P07, M05, M06, B11; Design Ref: §10, §12.1, §16.2
// Anonymous tracking lookup form (Nama Pemohon + Nama Kegiatan) via POST-style engine call.
// Zero PII in URL query string, zero autocomplete suggestions, handles 429 rate limits cleanly.

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { HelpCircle, KeyRound, Search, ShieldCheck } from 'lucide-react';
import { api, isApiError } from '@/lib/api';
import { useOverlay } from '@/components/overlays/OverlayContext';
import {
  AlertBanner,
  Button,
  Card,
  FormErrorSummary,
  TextInput,
} from '@/components/ui';
import { writeTrackingStorage } from './applicant-helpers';

export function TrackingLookup() {
  const router = useRouter();
  const { openOverlay } = useOverlay();

  const [applicantName, setApplicantName] = React.useState('');
  const [eventName, setEventName] = React.useState('');
  const [fieldErrors, setFieldErrors] = React.useState<{
    applicant_name?: string;
    event_name?: string;
  }>({});
  const [bannerError, setBannerError] = React.useState<{
    tone: 'warning' | 'danger';
    title: string;
    description: string;
  } | null>(null);
  const [pending, setPending] = React.useState(false);

  const applicantRef = React.useRef<HTMLInputElement>(null);
  const eventRef = React.useRef<HTMLInputElement>(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (pending) return;

    const nextErrors: { applicant_name?: string; event_name?: string } = {};
    if (applicantName.trim().length < 2) {
      nextErrors.applicant_name = 'Nama pemohon minimal 2 karakter.';
    }
    if (eventName.trim().length < 3) {
      nextErrors.event_name = 'Nama kegiatan minimal 3 karakter.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setBannerError(null);
      if (nextErrors.applicant_name) {
        applicantRef.current?.focus();
      } else {
        eventRef.current?.focus();
      }
      return;
    }

    setFieldErrors({});
    setBannerError(null);
    setPending(true);

    try {
      const response = await api.public.lookupTracking({
        applicant_name: applicantName.trim(),
        event_name: eventName.trim(),
      });

      writeTrackingStorage({
        response,
        looked_up_at: new Date().toISOString(),
      });

      setPending(false);
      router.push('/lacak/hasil');
    } catch (err: unknown) {
      setPending(false);
      if (isApiError(err)) {
        if (err.status === 429) {
          setBannerError({
            tone: 'warning',
            title: 'Terlalu banyak percobaan pencarian',
            description:
              typeof err.retry_after === 'number'
                ? `Mohon tunggu ${err.retry_after} detik sebelum mencoba mencari kembali.`
                : err.message,
          });
          return;
        }
        if (err.status === 422 && err.field_errors) {
          setFieldErrors({
            applicant_name: err.field_errors.applicant_name,
            event_name: err.field_errors.event_name,
          });
          return;
        }
        setBannerError({
          tone: 'danger',
          title: 'Pencarian belum dapat diproses',
          description: err.message,
        });
      } else {
        setBannerError({
          tone: 'danger',
          title: 'Pencarian belum dapat diproses',
          description:
            'Terjadi kendala saat memeriksa status pengajuan. Silakan coba lagi.',
        });
      }
    }
  };

  const summaryErrors = [
    ...(fieldErrors.applicant_name
      ? [{ fieldId: 'lacak-nama-pemohon', message: fieldErrors.applicant_name }]
      : []),
    ...(fieldErrors.event_name
      ? [{ fieldId: 'lacak-nama-kegiatan', message: fieldErrors.event_name }]
      : []),
  ];

  return (
    <div className="mx-auto max-w-[520px] space-y-6">
      <div className="space-y-2 text-center">
        <h1 className="page-title text-[var(--text-primary)]">
          Lacak Pengajuan
        </h1>
        <p className="text-[15px] leading-[24px] text-[var(--text-secondary)]">
          Periksa status ringkas pengajuan peminjaman ruangan tanpa perlu
          membuat akun.
        </p>
      </div>

      <Card padding="lg" elevated>
        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          <p className="text-[12px] text-[var(--text-secondary)]">
            <span className="text-[var(--danger-fg)]" aria-hidden="true">
              *
            </span>{' '}
            Wajib diisi
          </p>

          {summaryErrors.length > 0 ? (
            <FormErrorSummary errors={summaryErrors} />
          ) : null}

          {bannerError ? (
            <AlertBanner
              tone={bannerError.tone}
              title={bannerError.title}
              description={bannerError.description}
            />
          ) : null}

          <TextInput
            ref={applicantRef}
            id="lacak-nama-pemohon"
            label="Nama Pemohon"
            required
            value={applicantName}
            onChange={(e) => {
              setApplicantName(e.target.value);
              if (fieldErrors.applicant_name) {
                setFieldErrors((prev) => ({
                  ...prev,
                  applicant_name: undefined,
                }));
              }
            }}
            autoComplete="off"
            spellCheck={false}
            placeholder="Masukkan nama lengkap sesuai formulir pengajuan"
            error={fieldErrors.applicant_name}
            disabled={pending}
          />

          <TextInput
            ref={eventRef}
            id="lacak-nama-kegiatan"
            label="Nama Kegiatan"
            required
            value={eventName}
            onChange={(e) => {
              setEventName(e.target.value);
              if (fieldErrors.event_name) {
                setFieldErrors((prev) => ({ ...prev, event_name: undefined }));
              }
            }}
            autoComplete="off"
            spellCheck={false}
            placeholder="Masukkan nama kegiatan secara persis"
            helperText="Pencarian memakai pencocokan nama pemohon dan nama kegiatan serta tidak menampilkan dokumen pribadi."
            error={fieldErrors.event_name}
            disabled={pending}
          />

          <div className="space-y-2.5 pt-1">
            <Button
              type="submit"
              variant="primary"
              fullWidth
              pending={pending}
              pendingLabel="Mencari pengajuan…"
              leadingIcon={<Search className="h-4 w-4" />}
            >
              Cari Pengajuan
            </Button>

            <Button
              type="button"
              variant="secondary"
              fullWidth
              disabled={pending}
              leadingIcon={<KeyRound className="h-4 w-4" />}
              onClick={() =>
                openOverlay('guest-verify', { redirectToDetail: true })
              }
            >
              Saya Punya Kode Akses
            </Button>
          </div>
        </form>
      </Card>

      <div className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface)] p-4">
        <div className="flex items-start gap-3">
          <ShieldCheck
            className="mt-0.5 h-5 w-5 shrink-0 text-[var(--primary)]"
            aria-hidden="true"
          />
          <div className="min-w-0 flex-1 space-y-2">
            <p className="text-[13px] leading-[20px] text-[var(--text-secondary)]">
              Pencarian publik hanya menampilkan status ringkas. Untuk melihat
              dokumen, mengajukan ke pengelola gedung, atau melakukan revisi,
              gunakan kode akses privat Anda.
            </p>
            <button
              type="button"
              onClick={() => openOverlay('access-help', { mode: 'guest' })}
              className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 text-[14px] font-semibold text-[var(--link)] hover:text-[var(--link-hover)] hover:underline"
            >
              <HelpCircle className="h-4 w-4" aria-hidden="true" />
              <span>Kehilangan kode atau tautan akses privat?</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
