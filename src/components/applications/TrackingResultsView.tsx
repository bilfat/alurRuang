'use client';

// PRD Ref: P08, M05, M06, B11; Design Ref: §9, §12.1, §16.2
// Minimal anonymous tracking lookup results view reading strictly from sessionStorage.
// Privacy guarantees:
// - Single match: ONLY minimal status summary + next step hint (ZERO NIM, email, docs, internal notes, or private code)
// - Multiple matches: generic message with ZERO list and ZERO count disclosure
// - Not found: generic message without confirming/denying applicant existence

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  HelpCircle,
  KeyRound,
  SearchX,
  ShieldAlert,
} from 'lucide-react';
import { resolvePrimaryApplicantStatus } from '@/lib/ui/status-map';
import { useOverlay } from '@/components/overlays/OverlayContext';
import {
  AlertBanner,
  Button,
  Card,
  KeyValueList,
  StatusBadge,
  ToneBadge,
} from '@/components/ui';
import {
  clearTrackingStorage,
  getFacilityTypeLabel,
  readTrackingStorage,
  type StoredTrackingPayload,
} from './applicant-helpers';

export function TrackingResultsView() {
  const router = useRouter();
  const { openOverlay } = useOverlay();

  const [payload, setPayload] = React.useState<StoredTrackingPayload | null>(
    null,
  );
  const [checked, setChecked] = React.useState(false);

  React.useEffect(() => {
    const stored = readTrackingStorage();
    if (!stored) {
      router.replace('/lacak');
      return;
    }
    setPayload(stored);
    setChecked(true);
  }, [router]);

  if (!checked || !payload) {
    return null;
  }

  const { response } = payload;

  return (
    <div className="mx-auto max-w-[600px] space-y-6" aria-live="polite">
      <div className="space-y-2">
        <Link
          href="/lacak"
          onClick={() => clearTrackingStorage()}
          className="inline-flex min-h-[44px] items-center gap-1.5 text-[14px] font-semibold text-[var(--link)] no-underline hover:text-[var(--link-hover)] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Cari Pengajuan Lain</span>
        </Link>
        <h1 className="page-title text-[var(--text-primary)]">
          Hasil Pelacakan Ringkas
        </h1>
        <p className="text-[14px] leading-[22px] text-[var(--text-secondary)]">
          Demi menjaga privasi, halaman ini hanya menampilkan ringkasan status
          tanpa data pribadi maupun berkas lampiran.
        </p>
      </div>

      {response.status === 'SINGLE_MATCH' ? (() => {
        const summary = response.summary;
        const primary = resolvePrimaryApplicantStatus({
          request_lifecycle: summary.request_lifecycle,
          cancellation_status: summary.cancellation_status,
          booking_status: summary.booking_status,
          letter_status: summary.letter_status,
          conflict_state: summary.conflict_state,
          // Minimal public summary never carries exact schedule timestamps
          end_iso: '',
        });

        return (
          <Card padding="lg" elevated className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <p className="text-[13px] font-medium text-[var(--text-secondary)]">
                  Nomor Referensi
                </p>
                <p className="mono-ref text-[18px] font-bold text-[var(--text-primary)]">
                  {summary.reference}
                </p>
              </div>
              <ToneBadge
                tone={primary.tone}
                icon={primary.icon}
                label={primary.label}
              />
            </div>

            <KeyValueList
              columns={2}
              items={[
                {
                  label: 'Jalur Fasilitas',
                  value: getFacilityTypeLabel(summary.facility_type),
                },
                {
                  label: 'Status Surat',
                  value: (
                    <StatusBadge kind="letter" value={summary.letter_status} />
                  ),
                },
                {
                  label: 'Status Booking',
                  value: (
                    <StatusBadge
                      kind="booking"
                      value={summary.booking_status}
                    />
                  ),
                },
                ...(summary.conflict_state !== 'NONE'
                  ? [
                      {
                        label: 'Status Konflik',
                        value: (
                          <StatusBadge
                            kind="conflict"
                            value={summary.conflict_state}
                          />
                        ),
                      },
                    ]
                  : []),
              ]}
            />

            <AlertBanner
              tone={
                primary.tone === 'success' ||
                primary.tone === 'info' ||
                primary.tone === 'warning' ||
                primary.tone === 'danger' ||
                primary.tone === 'revision'
                  ? primary.tone
                  : 'neutral'
              }
              title="Langkah berikutnya"
              description={primary.nextStepHint}
            />

            <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
              <Button
                variant="primary"
                leadingIcon={<KeyRound className="h-4 w-4" />}
                onClick={() =>
                  openOverlay('guest-verify', {
                    referenceHint: summary.reference,
                    redirectToDetail: true,
                  })
                }
              >
                Verifikasi & Lihat Detail
              </Button>
              <Button
                variant="secondary"
                leadingIcon={<HelpCircle className="h-4 w-4" />}
                onClick={() => openOverlay('access-help', { mode: 'guest' })}
              >
                Bantuan Akses
              </Button>
            </div>
          </Card>
        );
      })() : null}

      {response.status === 'MULTIPLE_MATCHES' ? (
        <Card padding="lg" elevated className="space-y-5">
          <div className="flex items-start gap-3.5">
            <div
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--warning-bg)] text-[var(--warning-fg)]"
              aria-hidden="true"
            >
              <ShieldAlert className="h-6 w-6" />
            </div>
            <div className="min-w-0 flex-1 space-y-1.5">
              <h2 className="heading-4 text-[var(--text-primary)]">
                Diperlukan kode akses privat
              </h2>
              <p className="text-[14px] leading-[22px] text-[var(--text-secondary)]">
                Ditemukan lebih dari satu pengajuan dengan nama serupa. Masukkan
                kode akses privat untuk membuka pengajuan yang tepat.
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
            <Button
              variant="primary"
              leadingIcon={<KeyRound className="h-4 w-4" />}
              onClick={() =>
                openOverlay('guest-verify', { redirectToDetail: true })
              }
            >
              Masukkan Kode Akses Privat
            </Button>
            <Button
              variant="secondary"
              leadingIcon={<HelpCircle className="h-4 w-4" />}
              onClick={() => openOverlay('access-help', { mode: 'guest' })}
            >
              Bantuan Akses
            </Button>
          </div>
        </Card>
      ) : null}

      {response.status === 'NOT_FOUND' ? (
        <Card padding="lg" elevated className="space-y-5">
          <div className="flex items-start gap-3.5">
            <div
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--slate-100)] text-[var(--text-secondary)]"
              aria-hidden="true"
            >
              <SearchX className="h-6 w-6" />
            </div>
            <div className="min-w-0 flex-1 space-y-1.5">
              <h2 className="heading-4 text-[var(--text-primary)]">
                Pengajuan tidak ditemukan
              </h2>
              <p className="text-[14px] leading-[22px] text-[var(--text-secondary)]">
                Tidak ada pengajuan yang cocok dengan kombinasi nama pemohon dan
                nama kegiatan tersebut. Pastikan ejaan sesuai formulir atau
                gunakan kode akses privat Anda.
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
            <Link
              href="/lacak"
              onClick={() => clearTrackingStorage()}
              className="btn btn-primary min-h-[44px]"
            >
              Cari Ulang
            </Link>
            <Button
              variant="secondary"
              leadingIcon={<KeyRound className="h-4 w-4" />}
              onClick={() =>
                openOverlay('guest-verify', { redirectToDetail: true })
              }
            >
              Saya Punya Kode Akses
            </Button>
            <Button
              variant="ghost"
              leadingIcon={<HelpCircle className="h-4 w-4" />}
              onClick={() => openOverlay('access-help', { mode: 'guest' })}
            >
              Bantuan Akses
            </Button>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
