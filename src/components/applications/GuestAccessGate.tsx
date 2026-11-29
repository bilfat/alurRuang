'use client';

// PRD Ref: P09–P14, M05, M06, B11; Design Ref: §11, §16.2
// StrictMode-safe private guest access gate:
// - Extracts `#access=<token>` once via ref guard & strips URL hash immediately via history.replaceState
// - Never flashes cached private application data when session is missing, invalid, or revoked (401)
// - Subscribes to engine DB updates so session revocation immediately hides private DOM and opens M05

import * as React from 'react';
import Link from 'next/link';
import { HelpCircle, KeyRound, Lock, Search } from 'lucide-react';
import { api, isApiError } from '@/lib/api';
import { subscribeDb } from '@/lib/engine/db';
import type { Application } from '@/types/domain';
import { useOverlay } from '@/components/overlays/OverlayContext';
import { AlertBanner, Button, Card, Skeleton } from '@/components/ui';

export interface GuestAccessGateProps {
  applicationId: string;
  children: (ctx: {
    application: Application;
    refresh: () => Promise<void>;
  }) => React.ReactNode;
}

type GateStatus = 'checking' | 'authorized' | 'locked' | 'error';

function extractAccessTokenFromHash(): string | null {
  if (typeof window === 'undefined') return null;
  const rawHash = window.location.hash;
  if (!rawHash || rawHash.length < 2) return null;
  const match = rawHash.match(/(?:^#|&)access=([^&]+)/);
  if (!match || !match[1]) return null;
  try {
    return decodeURIComponent(match[1]).trim() || null;
  } catch {
    return match[1].trim() || null;
  }
}

export function GuestAccessGate({
  applicationId,
  children,
}: GuestAccessGateProps) {
  const { openOverlay } = useOverlay();

  const [status, setStatus] = React.useState<GateStatus>('checking');
  const [application, setApplication] = React.useState<Application | null>(null);
  const [lockReason, setLockReason] = React.useState<string | null>(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  // StrictMode-safe refs: preserve extracted `#access=` token across dev double-mount
  // and deduplicate in-flight exchange calls.
  const consumedHashRef = React.useRef<string | null>(null);
  const hashConsumedForIdRef = React.useRef<string | null>(null);
  const exchangePromiseRef = React.useRef<Promise<void> | null>(null);
  const autoOpenedVerifyRef = React.useRef(false);

  const loadAuthorizedApplication = React.useCallback(async () => {
    try {
      const response = await api.guest.getApplication(applicationId);
      if (response.data.id !== applicationId) {
        setApplication(null);
        setStatus('locked');
        setLockReason(
          'Sesi aktif saat ini berlaku untuk pengajuan lain. Verifikasi kode akses pengajuan ini untuk melanjutkan.',
        );
        return;
      }
      setApplication(response.data);
      setLockReason(null);
      setErrorMessage(null);
      setStatus('authorized');
    } catch (err: unknown) {
      // Immediately clear private DOM state on 401/403/404 so no cached data flashes
      setApplication(null);
      if (isApiError(err) && (err.status === 401 || err.status === 403)) {
        setLockReason(err.message);
        setStatus('locked');
      } else if (isApiError(err) && err.status === 404) {
        setLockReason(
          'Pengajuan tidak dapat dibuka atau kode akses tidak cocok. Verifikasi kode akses privat Anda.',
        );
        setStatus('locked');
      } else {
        setErrorMessage(
          isApiError(err) || err instanceof Error
            ? err.message
            : 'Gagal memuat data pengajuan. Silakan coba lagi.',
        );
        setStatus('error');
      }
    }
  }, [applicationId]);

  React.useEffect(() => {
    let active = true;

    // Reset hash guard when navigating to a different applicationId
    if (hashConsumedForIdRef.current !== applicationId) {
      hashConsumedForIdRef.current = applicationId;
      consumedHashRef.current = null;
      exchangePromiseRef.current = null;
      autoOpenedVerifyRef.current = false;
      setApplication(null);
      setStatus('checking');
    }

    // 1. Check URL fragment `#access=<token>` once and strip immediately
    const hashToken = extractAccessTokenFromHash();
    if (hashToken) {
      consumedHashRef.current = hashToken;
      try {
        window.history.replaceState(
          null,
          '',
          window.location.pathname + window.location.search,
        );
      } catch {
        // Ignore history.replaceState restrictions in synthetic test environments
      }
    }

    const runVerification = async () => {
      const pendingToken = consumedHashRef.current;

      if (pendingToken) {
        try {
          if (!exchangePromiseRef.current) {
            exchangePromiseRef.current = api.guest
              .exchangeAccess({
                access_code: pendingToken,
                application_id: applicationId,
              })
              .then(() => {
                consumedHashRef.current = null;
              });
          }
          await exchangePromiseRef.current;
          exchangePromiseRef.current = null;
        } catch (err: unknown) {
          consumedHashRef.current = null;
          exchangePromiseRef.current = null;
          if (!active) return;
          setApplication(null);
          setLockReason(
            isApiError(err)
              ? err.message
              : 'Tautan atau kode akses privat tidak valid, sudah dicabut, atau telah kedaluwarsa.',
          );
          setStatus('locked');
          return;
        }
      }

      if (!active) return;

      const session = api.guest.getSession(applicationId);
      if (!session) {
        setApplication(null);
        setLockReason(
          'Masukkan kode akses privat yang Anda terima saat pengajuan untuk membuka detail ini.',
        );
        setStatus('locked');
        return;
      }

      await loadAuthorizedApplication();
    };

    void runVerification();

    return () => {
      active = false;
    };
  }, [applicationId, loadAuthorizedApplication]);

  // Trigger GuestVerifyModal automatically once when gate enters locked state
  React.useEffect(() => {
    if (status === 'locked' && !autoOpenedVerifyRef.current) {
      autoOpenedVerifyRef.current = true;
      openOverlay('guest-verify', {
        applicationId,
        redirectToDetail: false,
        onVerified: () => {
          setStatus('checking');
          void loadAuthorizedApplication();
        },
      });
    }
  }, [status, applicationId, openOverlay, loadAuthorizedApplication]);

  // React to live DB updates (e.g. token revocation, admin decision, multi-tab update)
  React.useEffect(() => {
    return subscribeDb(() => {
      const session = api.guest.getSession(applicationId);
      if (!session) {
        // Immediately drop private data from DOM on revocation/expiry
        setApplication(null);
        setLockReason(
          'Sesi akses privat telah berakhir atau dicabut. Masukkan kode akses terbaru untuk membuka kembali.',
        );
        autoOpenedVerifyRef.current = false;
        setStatus('locked');
        return;
      }
      void loadAuthorizedApplication();
    });
  }, [applicationId, loadAuthorizedApplication]);

  const handleOpenVerify = () => {
    openOverlay('guest-verify', {
      applicationId,
      redirectToDetail: false,
      onVerified: () => {
        setStatus('checking');
        void loadAuthorizedApplication();
      },
    });
  };

  if (status === 'checking') {
    return (
      <div
        className="mx-auto max-w-[var(--public-max)] space-y-6 px-4 py-8 md:px-6 md:py-10 min-[1200px]:px-8"
        aria-busy="true"
        aria-label="Memeriksa sesi akses privat"
      >
        <div className="space-y-3">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-9 w-80 max-w-full" />
          <div className="flex flex-wrap gap-2">
            <Skeleton className="h-7 w-40 rounded-full" />
            <Skeleton className="h-7 w-44 rounded-full" />
          </div>
        </div>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-8">
            <Skeleton className="h-36 w-full rounded-[var(--radius-lg)]" />
            <Skeleton className="h-64 w-full rounded-[var(--radius-lg)]" />
          </div>
          <div className="space-y-4 lg:col-span-4">
            <Skeleton className="h-56 w-full rounded-[var(--radius-lg)]" />
          </div>
        </div>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="mx-auto max-w-[640px] px-4 py-12 md:px-6">
        <Card padding="lg" className="space-y-4">
          <AlertBanner
            tone="danger"
            title="Gagal memuat detail pengajuan"
            description={
              errorMessage ?? 'Terjadi kendala saat mengambil data pengajuan.'
            }
          />
          <div className="flex flex-wrap gap-3">
            <Button
              variant="primary"
              onClick={() => {
                setStatus('checking');
                void loadAuthorizedApplication();
              }}
            >
              Coba Lagi
            </Button>
            <Link href="/lacak" className="btn btn-secondary min-h-[44px]">
              Kembali ke Lacak Pengajuan
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  if (status !== 'authorized' || !application || application.id !== applicationId) {
    return (
      <div className="mx-auto max-w-[560px] px-4 py-12 md:px-6 md:py-16">
        <Card padding="lg" elevated className="space-y-5">
          <div className="flex items-start gap-3.5">
            <div
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--slate-100)] text-[var(--primary)]"
              aria-hidden="true"
            >
              <Lock className="h-6 w-6" />
            </div>
            <div className="min-w-0 flex-1 space-y-1.5">
              <h1 className="heading-3 text-[var(--text-primary)]">
                Halaman pengajuan memerlukan verifikasi privat
              </h1>
              <p className="text-[14px] leading-[22px] text-[var(--text-secondary)]">
                {lockReason ??
                  'Detail lengkap, dokumen, dan tindakan lanjutan hanya dapat diakses menggunakan kode atau tautan akses privat.'}
              </p>
            </div>
          </div>

          <AlertBanner
            tone="info"
            title="Perlindungan privasi pemohon"
            description="Sesi akses berlaku hanya untuk satu pengajuan pada tab peramban ini dan tidak disimpan secara permanen."
          />

          <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
            <Button
              variant="primary"
              leadingIcon={<KeyRound className="h-4 w-4" />}
              onClick={handleOpenVerify}
            >
              Masukkan Kode Akses
            </Button>
            <Button
              variant="secondary"
              leadingIcon={<HelpCircle className="h-4 w-4" />}
              onClick={() => openOverlay('access-help', { mode: 'guest' })}
            >
              Bantuan Akses
            </Button>
            <Link
              href="/lacak"
              className="btn btn-ghost min-h-[44px]"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
              <span>Lacak Pengajuan</span>
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <>
      {children({
        application,
        refresh: loadAuthorizedApplication,
      })}
    </>
  );
}
