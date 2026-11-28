'use client';

// PRD Ref: M05; Design Ref: §11, §13
// Private guest access code verification modal with show/hide, rate limit handling,
// and non-stacking swap to AccessHelpModal.

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, HelpCircle, KeyRound } from 'lucide-react';
import { api, isApiError } from '@/lib/api';
import { AlertBanner, Button } from '@/components/ui';
import {
  OverlayBody,
  OverlayFooter,
  OverlayHeader,
} from '../OverlayHost';
import type { GuestVerifyModalProps, OverlayInjectedProps } from '../registry';

export function GuestVerifyModal(
  props: GuestVerifyModalProps & OverlayInjectedProps,
) {
  const {
    applicationId,
    referenceHint,
    redirectToDetail = true,
    onVerified,
    close,
    replace,
    setPending,
    pending,
  } = props;
  const router = useRouter();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const inputId = React.useId();

  const [accessCode, setAccessCode] = React.useState('');
  const [showCode, setShowCode] = React.useState(false);
  const [fieldError, setFieldError] = React.useState<string | null>(null);
  const [bannerError, setBannerError] = React.useState<{
    tone: 'danger' | 'warning';
    title: string;
    detail: string;
  } | null>(null);

  React.useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleaned = accessCode.trim();
    if (cleaned.length < 8) {
      setFieldError('Masukkan kode akses privat yang valid.');
      inputRef.current?.focus();
      return;
    }

    setFieldError(null);
    setBannerError(null);
    setPending(true);

    try {
      const result = await api.guest.exchangeAccess({
        access_code: cleaned,
        application_id: applicationId,
      });
      setPending(false);
      close();
      onVerified?.(result);
      if (redirectToDetail) {
        router.push(`/pengajuan/${result.application_id}`);
      }
    } catch (err: unknown) {
      setPending(false);
      if (isApiError(err)) {
        if (err.status === 429) {
          setBannerError({
            tone: 'warning',
            title: 'Terlalu banyak percobaan verifikasi',
            detail:
              typeof err.retry_after === 'number'
                ? `Silakan coba kembali dalam ${err.retry_after} detik.`
                : err.message,
          });
        } else if (err.status === 422 && err.field_errors?.access_code) {
          setFieldError(err.field_errors.access_code);
        } else {
          setBannerError({
            tone: 'danger',
            title: 'Verifikasi gagal',
            detail:
              'Kode akses privat tidak cocok, sudah dicabut, atau telah kedaluwarsa.',
          });
        }
      } else {
        setBannerError({
          tone: 'danger',
          title: 'Verifikasi gagal',
          detail: 'Terjadi kendala saat memeriksa kode akses. Silakan coba lagi.',
        });
      }
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
      <OverlayHeader
        title="Verifikasi akses privat"
        description={
          referenceHint
            ? `Masukkan kode akses privat untuk membuka detail pengajuan ${referenceHint}.`
            : 'Masukkan kode akses privat yang Anda terima saat pengajuan dikirim.'
        }
        icon={<KeyRound className="h-5 w-5 text-[var(--primary)]" />}
        onClose={close}
        closeDisabled={pending}
      />

      <OverlayBody className="space-y-4">
        {bannerError ? (
          <AlertBanner
            tone={bannerError.tone}
            title={bannerError.title}
            description={bannerError.detail}
          />
        ) : null}

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor={inputId}
            className="text-[14px] leading-[20px] font-semibold text-[var(--text-primary)]"
          >
            Kode akses privat
            <span className="ml-1 text-[var(--danger-fg)]" aria-hidden="true">
              *
            </span>
          </label>
          <div className="relative flex items-center">
            <input
              ref={inputRef}
              id={inputId}
              type={showCode ? 'text' : 'password'}
              value={accessCode}
              onChange={(e) => {
                setAccessCode(e.target.value);
                if (fieldError) setFieldError(null);
              }}
              autoComplete="off"
              spellCheck={false}
              placeholder="Tempel kode akses privat Anda"
              aria-invalid={Boolean(fieldError) || undefined}
              aria-describedby={
                fieldError ? `${inputId}-error` : `${inputId}-helper`
              }
              disabled={pending}
              className="field mono-ref pr-12 text-[16px] md:text-[14px]"
            />
            <button
              type="button"
              aria-label={
                showCode ? 'Sembunyikan kode akses' : 'Tampilkan kode akses'
              }
              onClick={() => setShowCode((v) => !v)}
              disabled={pending}
              className="absolute right-0 inline-flex h-[44px] w-[44px] cursor-pointer items-center justify-center rounded-[var(--radius-md)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              {showCode ? (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
          {fieldError ? (
            <p
              id={`${inputId}-error`}
              role="alert"
              className="text-[13px] leading-[20px] text-[var(--danger-fg)]"
            >
              {fieldError}
            </p>
          ) : (
            <p
              id={`${inputId}-helper`}
              className="text-[13px] leading-[20px] text-[var(--text-secondary)]"
            >
              Akses hanya berlaku untuk satu pengajuan dan disimpan pada sesi
              tab peramban saat ini.
            </p>
          )}
        </div>

        <div>
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              replace('access-help', {
                mode: 'guest',
                returnTo: {
                  type: 'guest-verify',
                  props: {
                    applicationId,
                    referenceHint,
                    redirectToDetail,
                    onVerified,
                  },
                },
              })
            }
            className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 text-[14px] font-semibold text-[var(--link)] hover:text-[var(--link-hover)] hover:underline"
          >
            <HelpCircle className="h-4 w-4" aria-hidden="true" />
            <span>Lupa atau kehilangan kode akses privat?</span>
          </button>
        </div>
      </OverlayBody>

      <OverlayFooter>
        <Button variant="secondary" onClick={close} disabled={pending}>
          Batal
        </Button>
        <Button
          type="submit"
          variant="primary"
          pending={pending}
          pendingLabel="Memverifikasi…"
        >
          Verifikasi
        </Button>
      </OverlayFooter>
    </form>
  );
}
