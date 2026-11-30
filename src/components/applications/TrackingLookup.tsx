'use client';

// PRD Ref: P07, M05, M06, B11; Design Ref: §10, §12.1, §16.2
// Anonymous tracking lookup form (Nama Pemohon + Nama Kegiatan) via POST-style engine call.
// Zero PII in URL query string, zero autocomplete suggestions, handles 429 rate limits cleanly.

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ChevronDown,
  ChevronUp,
  HelpCircle,
  KeyRound,
  PlusCircle,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { api, isApiError } from '@/lib/api';
import type { ConsultationInquiry, StudentSimProfile } from '@/types/domain';
import { formatWibDateTime, formatWibInterval } from '@/lib/ui/date-time';
import {
  STUDENT_SIM_EVENT,
  StudentSimMenu,
} from '@/components/auth/StudentSimMenu';
import { useOverlay } from '@/components/overlays/OverlayContext';
import {
  AlertBanner,
  Button,
  Card,
  FormErrorSummary,
  StatusBadge,
  TextInput,
  ToneBadge,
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
  const [showOtherLookup, setShowOtherLookup] = React.useState(false);
  const [studentSession, setStudentSession] =
    React.useState<StudentSimProfile | null>(null);
  const [studentApps, setStudentApps] = React.useState<
    Awaited<ReturnType<typeof api.public.listStudentSimApplications>>
  >([]);
  const [studentInquiries, setStudentInquiries] = React.useState<
    ConsultationInquiry[]
  >([]);

  React.useEffect(() => {
    let active = true;
    const syncStudent = async () => {
      const sim = await api.auth.getStudentDemoSession();
      if (!active) return;
      setStudentSession(sim);
      if (sim) {
        const [appsList, inquiriesList] = await Promise.all([
          api.public.listStudentSimApplications(sim.email),
          api.public.listStudentConsultations(sim.email),
        ]);
        if (active) {
          setStudentApps(appsList);
          setStudentInquiries(inquiriesList);
        }
      } else {
        setStudentApps([]);
        setStudentInquiries([]);
      }
    };
    void syncStudent();
    const handler = () => {
      void syncStudent();
    };
    window.addEventListener(STUDENT_SIM_EVENT, handler);
    return () => {
      active = false;
      window.removeEventListener(STUDENT_SIM_EVENT, handler);
    };
  }, []);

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

  const lookupFormCard = (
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
  );

  return (
    <div
      className={[
        'mx-auto space-y-6',
        studentSession ? 'max-w-[760px]' : 'max-w-[520px]',
      ].join(' ')}
    >
      <div className="space-y-2 text-center">
        <h1 className="page-title text-[var(--text-primary)]">
          {studentSession ? 'Riwayat Pengajuan' : 'Lacak Pengajuan'}
        </h1>
        <p className="text-[15px] leading-[24px] text-[var(--text-secondary)]">
          {studentSession
            ? `Seluruh pengajuan dan permintaan informasi atas akun ${studentSession.full_name} tersinkron otomatis di bawah ini.`
            : 'Periksa status ringkas pengajuan peminjaman ruangan tanpa perlu membuat akun, atau masuk untuk melihat riwayat tersinkron.'}
        </p>
      </div>

      {studentSession ? (
        <>
          <Card padding="lg" elevated className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
              <div className="space-y-0.5">
                <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">
                  Riwayat Pengajuan Saya
                </h2>
                <p className="text-[12px] leading-[18px] text-[var(--text-secondary)]">
                  {studentSession.full_name} · {studentSession.affiliation_label}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <StudentSimMenu nextPath="/lacak" />
                <Link
                  href="/pengajuan/baru"
                  className="btn btn-primary min-h-[40px] px-3.5 py-1.5 text-[13px]"
                >
                  <PlusCircle className="h-4 w-4" aria-hidden="true" />
                  <span>Ajukan Baru</span>
                </Link>
              </div>
            </div>

            {studentSession.affiliation_kind === 'MAHASISWA_MANDIRI' ? (
              <div className="space-y-4">
                <AlertBanner
                  tone="warning"
                  title="Akun mahasiswa mandiri"
                  description="Mahasiswa mandiri tanpa afiliasi organisasi diarahkan ke layanan permintaan informasi/konsultasi ASUS. Riwayat permintaan informasi Anda tercatat di bawah ini."
                />
                {studentInquiries.length > 0 ? (
                  <ul className="m-0 list-none space-y-2.5 p-0">
                    {studentInquiries.map((inq) => (
                      <li
                        key={inq.id}
                        className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-3.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="mono-ref text-[12px] font-semibold text-[var(--primary)]">
                            {inq.reference}
                          </span>
                          <ToneBadge
                            tone="info"
                            icon="Info"
                            label="Permintaan informasi"
                          />
                        </div>
                        <p className="mt-1 mb-0 text-[14px] font-semibold text-[var(--text-primary)]">
                          {inq.topic}
                        </p>
                        <p className="mt-0.5 mb-0 text-[12px] text-[var(--text-secondary)]">
                          {inq.preferred_room_name
                            ? `${inq.preferred_room_name} · `
                            : ''}
                          Dikirim {formatWibDateTime(inq.created_at)}
                        </p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="m-0 text-[13px] text-[var(--text-secondary)]">
                    Belum ada permintaan informasi tersimpan atas akun{' '}
                    {studentSession.full_name}.
                  </p>
                )}
              </div>
            ) : studentApps.length > 0 ? (
              <ul className="m-0 list-none space-y-2.5 p-0">
                {studentApps.map((item) => (
                  <li
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-3.5"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="mono-ref text-[12px] font-semibold text-[var(--primary)]">
                          {item.reference}
                        </span>
                        <span className="tabular text-[12px] text-[var(--text-secondary)]">
                          Versi {item.active_revision_number}
                        </span>
                      </div>
                      <p className="m-0 truncate text-[14px] font-semibold text-[var(--text-primary)]">
                        {item.event_name}
                      </p>
                      <p className="tabular m-0 text-[12px] text-[var(--text-secondary)]">
                        {item.room_name} ·{' '}
                        {formatWibInterval(item.start_iso, item.end_iso)}
                      </p>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        <StatusBadge kind="letter" value={item.letter_status} />
                        <StatusBadge kind="booking" value={item.booking_status} />
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      leadingIcon={<KeyRound className="h-3.5 w-3.5" />}
                      onClick={() =>
                        openOverlay('guest-verify', {
                          referenceHint: item.reference,
                          redirectToDetail: true,
                        })
                      }
                    >
                      Buka Detail
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="space-y-3 rounded-[var(--radius-md)] border border-dashed border-[var(--border-subtle)] bg-[var(--slate-50)] p-5 text-center">
                <p className="m-0 text-[14px] font-medium text-[var(--text-primary)]">
                  Belum ada pengajuan atas nama {studentSession.full_name}.
                </p>
                <p className="m-0 text-[13px] text-[var(--text-secondary)]">
                  Pengajuan baru yang Anda kirim akan otomatis muncul dan
                  tersinkron di halaman ini.
                </p>
              </div>
            )}
          </Card>

          <div className="space-y-3">
            <button
              type="button"
              aria-expanded={showOtherLookup}
              onClick={() => setShowOtherLookup((v) => !v)}
              className="flex min-h-[44px] w-full cursor-pointer items-center justify-between rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface)] px-4 py-3 text-left text-[14px] font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--slate-50)]"
            >
              <span>Cari pengajuan lain dengan nama atau kode akses</span>
              {showOtherLookup ? (
                <ChevronUp className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
              )}
            </button>
            {showOtherLookup ? lookupFormCard : null}
          </div>
        </>
      ) : (
        <>
          {lookupFormCard}

          <Card padding="md" className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="m-0 text-[14px] font-semibold text-[var(--text-primary)]">
                Lihat Riwayat Pengajuan Tersinkron
              </p>
              <p className="m-0 text-[12px] leading-[18px] text-[var(--text-secondary)]">
                Masuk dengan akun mahasiswa agar seluruh pengajuan Anda langsung
                tampil tanpa perlu mencari satu per satu.
              </p>
            </div>
            <StudentSimMenu nextPath="/lacak" loginLabel="Masuk Akun" />
          </Card>
        </>
      )}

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
