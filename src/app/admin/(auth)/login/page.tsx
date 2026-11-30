'use client';

// PRD Ref: A01; Design Ref: §1.2, §2.4, §12.2
// Admin login page: 45/55 desktop split (geometric brand panel + 420px login card),
// mobile form-only, generic auth errors, 429 retry display, M06 help, and demo role login buttons.

import * as React from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  Building2,
  Eye,
  EyeOff,
  FileCheck2,
  GraduationCap,
  HelpCircle,
  Lock,
  PanelsTopLeft,
  ShieldCheck,
  User,
  Users,
} from 'lucide-react';
import { api, isApiError } from '@/lib/api';
import { SEED_CREDENTIALS } from '@/lib/engine/seed';
import { canAccessRoutePrefix } from '@/lib/ui/permissions';
import { sanitizeNextPath } from '@/lib/ui/safe-redirect';
import type { AdminAccount, StudentSimProfile } from '@/types/domain';
import { AlertBanner, Button, Skeleton, TextInput } from '@/components/ui';
import { useOverlay } from '@/components/overlays/OverlayContext';
import { useToast } from '@/components/overlays/ToastContext';
import { STUDENT_SIM_EVENT } from '@/components/auth/StudentSimMenu';
import { clearIntentionalLogout } from '@/components/shell/AdminSessionContext';

type AdminRoleCode = AdminAccount['role'];

interface DemoRoleOption {
  key: string;
  role: AdminRoleCode;
  label: string;
  scopeHint: string;
  email: string;
  password: string;
}

const DEMO_ROLE_OPTIONS: readonly DemoRoleOption[] = [
  {
    key: 'ditmawa',
    role: 'DITMAWA',
    label: 'Ditmawa',
    scopeHint: 'Peninjau surat umum',
    email: SEED_CREDENTIALS.ditmawa.email,
    password: SEED_CREDENTIALS.ditmawa.password,
  },
  {
    key: 'logas-coordinator',
    role: 'LOGAS',
    label: 'LOGAS / ASUS',
    scopeHint: 'Semua gedung kampus',
    email: SEED_CREDENTIALS.logasCoordinator.email,
    password: SEED_CREDENTIALS.logasCoordinator.password,
  },
  {
    key: 'logas-gsg',
    role: 'LOGAS',
    label: 'LOGAS (GSG)',
    scopeHint: 'Pengelola khusus GSG',
    email: SEED_CREDENTIALS.logasGsg.email,
    password: SEED_CREDENTIALS.logasGsg.password,
  },
  {
    key: 'faculty-fif',
    role: 'FACULTY',
    label: 'Admin Fakultas (FIF)',
    scopeHint: 'Fakultas Informatika',
    email: SEED_CREDENTIALS.facultyFif.email,
    password: SEED_CREDENTIALS.facultyFif.password,
  },
  {
    key: 'faculty-feb',
    role: 'FACULTY',
    label: 'Admin Fakultas (FEB)',
    scopeHint: 'Fakultas Ekonomi & Bisnis',
    email: SEED_CREDENTIALS.facultyFeb.email,
    password: SEED_CREDENTIALS.facultyFeb.password,
  },
  {
    key: 'super-admin',
    role: 'SUPER_ADMIN',
    label: 'Super Admin',
    scopeHint: 'Tata kelola & audit',
    email: SEED_CREDENTIALS.superAdmin.email,
    password: SEED_CREDENTIALS.superAdmin.password,
  },
];

function renderDemoRoleIcon(role: AdminRoleCode) {
  switch (role) {
    case 'DITMAWA':
      return <FileCheck2 className="h-4 w-4 shrink-0 text-[var(--info-fg)]" aria-hidden="true" />;
    case 'LOGAS':
      return <Building2 className="h-4 w-4 shrink-0 text-[var(--primary)]" aria-hidden="true" />;
    case 'FACULTY':
      return <GraduationCap className="h-4 w-4 shrink-0 text-[var(--success-fg)]" aria-hidden="true" />;
    case 'SUPER_ADMIN':
      return <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--warning-fg)]" aria-hidden="true" />;
  }
}

function resolvePostLoginDestination(
  account: AdminAccount,
  safeNext: string | null,
): string {
  if (!safeNext || !canAccessRoutePrefix(account.role, safeNext)) {
    return '/admin';
  }
  // Always route through /admin (A04) if an operational role lacks required scope
  // unless they explicitly targeted /admin/profil.
  const isProfile =
    safeNext === '/admin/profil' || safeNext.startsWith('/admin/profil/');
  if (!isProfile) {
    if (
      account.role === 'LOGAS' &&
      account.assignment.building_ids.length === 0 &&
      !account.assignment.can_create_public_buildings
    ) {
      return '/admin';
    }
    if (account.role === 'FACULTY' && account.assignment.unit_ids.length === 0) {
      return '/admin';
    }
  }
  return safeNext;
}

function renderStudentRoleIcon(kind: StudentSimProfile['affiliation_kind']) {
  switch (kind) {
    case 'UKM':
      return <GraduationCap className="h-4 w-4 shrink-0 text-[var(--primary)]" aria-hidden="true" />;
    case 'ORMAWA':
      return <Users className="h-4 w-4 shrink-0 text-[var(--success-fg)]" aria-hidden="true" />;
    case 'MAHASISWA_MANDIRI':
      return <User className="h-4 w-4 shrink-0 text-[var(--warning-fg)]" aria-hidden="true" />;
  }
}

function resolveStudentRoleTitle(kind: StudentSimProfile['affiliation_kind']): string {
  switch (kind) {
    case 'UKM':
      return 'Mahasiswa (UKM)';
    case 'ORMAWA':
      return 'Mahasiswa (Ormawa)';
    case 'MAHASISWA_MANDIRI':
      return 'Mahasiswa Mandiri';
  }
}

function AdminLoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { openOverlay } = useOverlay();
  const { toast } = useToast();

  const rawNext = searchParams.get('next');
  const safeNext = React.useMemo(() => sanitizeNextPath(rawNext), [rawNext]);
  const studentProfiles = React.useMemo(
    () => api.auth.getStudentDemoProfiles(),
    [],
  );

  const [checkingSession, setCheckingSession] = React.useState(true);
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [showPassword, setShowPassword] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [activeDemoKey, setActiveDemoKey] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>(
    {},
  );
  const [bannerError, setBannerError] = React.useState<{
    tone: 'danger' | 'warning';
    title: string;
    detail: string;
  } | null>(null);

  const passwordInputId = React.useId();

  // Redirect authenticated officers away from login page via A04 or safe next
  React.useEffect(() => {
    clearIntentionalLogout();
    let active = true;
    api.auth
      .getMe()
      .then((res) => {
        if (!active) return;
        router.replace(resolvePostLoginDestination(res.data, safeNext));
      })
      .catch(() => {
        if (active) setCheckingSession(false);
      });
    return () => {
      active = false;
    };
  }, [router, safeNext]);

  const executeLogin = async (
    targetEmail: string,
    targetPassword: string,
    demoKey: string | null = null,
  ) => {
    setFieldErrors({});
    setBannerError(null);
    setSubmitting(true);
    setActiveDemoKey(demoKey);

    try {
      clearIntentionalLogout();
      const res = await api.auth.login({
        email: targetEmail,
        password: targetPassword,
      });
      router.replace(resolvePostLoginDestination(res.account, safeNext));
    } catch (err: unknown) {
      setSubmitting(false);
      setActiveDemoKey(null);
      if (isApiError(err)) {
        if (err.field_errors) {
          setFieldErrors(err.field_errors);
        }
        if (err.status === 429) {
          setBannerError({
            tone: 'warning',
            title: 'Terlalu banyak percobaan login',
            detail:
              typeof err.retry_after === 'number'
                ? `Silakan coba kembali dalam ${err.retry_after} detik.`
                : err.message,
          });
        } else {
          setBannerError({
            tone: 'danger',
            title: 'Login belum berhasil',
            detail: err.message,
          });
        }
      } else {
        setBannerError({
          tone: 'danger',
          title: 'Terjadi kendala',
          detail: 'Tidak dapat memproses login saat ini. Silakan coba kembali.',
        });
      }
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleanEmail = email.trim();
    const nextFieldErrors: Record<string, string> = {};
    if (!cleanEmail) {
      nextFieldErrors.email = 'Alamat email wajib diisi.';
    }
    if (!password) {
      nextFieldErrors.password = 'Kata sandi wajib diisi.';
    }
    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      return;
    }

    await executeLogin(cleanEmail, password, null);
  };

  const handleDemoLogin = async (option: DemoRoleOption) => {
    setEmail(option.email);
    setPassword(option.password);
    await executeLogin(option.email, option.password, option.key);
  };

  const handleStudentLogin = async (profile: StudentSimProfile) => {
    setFieldErrors({});
    setBannerError(null);
    setSubmitting(true);
    setActiveDemoKey(profile.id);
    try {
      const next = await api.auth.loginStudentDemo(profile.id);
      window.dispatchEvent(new CustomEvent(STUDENT_SIM_EVENT));
      toast({
        tone: 'info',
        title: 'Sesi mahasiswa aktif',
        message: `${next.full_name} · ${next.affiliation_label}.`,
      });
      const destination =
        safeNext && !safeNext.startsWith('/admin') ? safeNext : '/';
      router.replace(destination);
    } catch {
      setSubmitting(false);
      setActiveDemoKey(null);
      setBannerError({
        tone: 'danger',
        title: 'Gagal masuk akun mahasiswa',
        detail: 'Silakan coba kembali beberapa saat lagi.',
      });
    }
  };

  if (checkingSession) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center p-6">
        <div className="w-full max-w-[420px] space-y-4 rounded-[var(--radius-xl)] border border-[var(--border-subtle)] bg-[var(--surface)] p-6 shadow-[var(--shadow-1)]">
          <Skeleton className="h-7 w-40" />
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
        </div>
      </div>
    );
  }

  return (
    <div className="grid min-h-[100dvh] grid-cols-1 lg:grid-cols-[45%_55%]">
      {/* Left geometric brand panel (desktop only) */}
      <aside
        aria-label="Identitas layanan petugas AlurRuang"
        className="dark-hero relative hidden flex-col justify-between overflow-hidden p-10 text-[var(--white)] lg:flex xl:p-14"
        style={{ background: 'var(--gradient-dark)' }}
      >
        {/* Subtle architectural floorplan geometric lines */}
        <svg
          aria-hidden="true"
          viewBox="0 0 600 600"
          fill="none"
          className="pointer-events-none absolute -right-24 -bottom-24 h-[460px] w-[460px] opacity-15"
        >
          <rect
            x="40"
            y="40"
            width="240"
            height="180"
            rx="16"
            stroke="currentColor"
            strokeWidth="2"
          />
          <rect
            x="300"
            y="40"
            width="240"
            height="280"
            rx="16"
            stroke="currentColor"
            strokeWidth="2"
          />
          <rect
            x="40"
            y="240"
            width="240"
            height="300"
            rx="16"
            stroke="currentColor"
            strokeWidth="2"
          />
          <rect
            x="300"
            y="340"
            width="240"
            height="200"
            rx="16"
            stroke="currentColor"
            strokeWidth="2"
          />
          <path
            d="M160 220V240M280 130H300M280 420H300"
            stroke="currentColor"
            strokeWidth="2"
            strokeDasharray="6 6"
          />
        </svg>

        <div className="relative z-10 flex items-center gap-3">
          <span
            className="flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] bg-[var(--white)]/12 text-[var(--white)]"
            aria-hidden="true"
          >
            <PanelsTopLeft className="h-5 w-5" />
          </span>
          <span className="font-heading text-[22px] font-bold tracking-[-0.035em] text-[var(--white)]">
            AlurRuang
          </span>
        </div>

        <div className="relative z-10 max-w-[42ch] space-y-4">
          <h2 className="heading-2 text-[var(--white)]">
            Ruang kerja terpadu untuk pemeriksaan surat dan penjadwalan fasilitas.
          </h2>
          <p className="text-[15px] leading-[24px] text-[var(--brand-100)]">
            Akses dashboard sesuai peran dan cakupan penugasan Anda untuk
            meninjau pengajuan, mengelola jadwal gedung, serta menyelesaikan
            bentrok ruang secara transparan.
          </p>
        </div>

        <div className="relative z-10 flex items-center gap-2 text-[13px] text-[var(--brand-100)]">
          <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Akses terbatas bagi petugas terdaftar · Zona waktu WIB</span>
        </div>
      </aside>

      {/* Right login card column */}
      <div className="flex flex-col items-center justify-center bg-[var(--surface)] px-4 py-10 sm:px-6 lg:px-10">
        <div className="w-full max-w-[480px] space-y-6">
          <div className="space-y-4">
            <Link
              href="/"
              className="inline-flex min-h-[44px] items-center gap-2 text-[14px] font-semibold text-[var(--text-secondary)] no-underline hover:text-[var(--primary)]"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Kembali ke Portal Publik</span>
            </Link>

            <div className="flex items-center gap-2.5 lg:hidden">
              <span
                className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--brand-700)] text-[var(--white)]"
                aria-hidden="true"
              >
                <PanelsTopLeft className="h-5 w-5" />
              </span>
              <span className="font-heading text-[20px] font-bold tracking-[-0.035em] text-[var(--brand-700)]">
                AlurRuang
              </span>
            </div>

            <div className="space-y-1.5">
              <h1 className="page-title text-[var(--text-primary)]">
                Masuk ke AlurRuang
              </h1>
              <p className="text-[14px] leading-[22px] text-[var(--text-secondary)]">
                Masuk menggunakan akun petugas terdaftar atau pilih akses cepat
                peran mahasiswa dan pengelola di bawah ini.
              </p>
            </div>
          </div>

          {bannerError ? (
            <AlertBanner
              tone={bannerError.tone}
              title={bannerError.title}
              description={bannerError.detail}
            />
          ) : null}

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <TextInput
              label="Email petugas"
              type="email"
              required
              autoComplete="username"
              placeholder="nama@institusi.ac.id"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (fieldErrors.email) {
                  setFieldErrors((prev) => ({ ...prev, email: '' }));
                }
              }}
              error={fieldErrors.email || undefined}
              disabled={submitting}
            />

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor={passwordInputId}
                className="text-[14px] leading-[20px] font-semibold text-[var(--text-primary)]"
              >
                Kata sandi
                <span className="ml-1 text-[var(--danger-fg)]" aria-hidden="true">
                  *
                </span>
              </label>
              <div className="relative flex items-center">
                <input
                  id={passwordInputId}
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (fieldErrors.password) {
                      setFieldErrors((prev) => ({ ...prev, password: '' }));
                    }
                  }}
                  aria-invalid={Boolean(fieldErrors.password) || undefined}
                  aria-describedby={
                    fieldErrors.password
                      ? `${passwordInputId}-error`
                      : undefined
                  }
                  disabled={submitting}
                  className="field pr-12 text-[16px] md:text-[14px]"
                />
                <button
                  type="button"
                  aria-label={
                    showPassword
                      ? 'Sembunyikan kata sandi'
                      : 'Tampilkan kata sandi'
                  }
                  onClick={() => setShowPassword((v) => !v)}
                  disabled={submitting}
                  className="absolute right-0 inline-flex h-[44px] w-[44px] cursor-pointer items-center justify-center rounded-[var(--radius-md)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              {fieldErrors.password ? (
                <p
                  id={`${passwordInputId}-error`}
                  role="alert"
                  className="text-[13px] leading-[20px] text-[var(--danger-fg)]"
                >
                  {fieldErrors.password}
                </p>
              ) : null}
            </div>

            <div className="pt-1">
              <Button
                type="submit"
                variant="primary"
                size="lg"
                fullWidth
                pending={submitting && activeDemoKey === null}
                disabled={submitting}
                pendingLabel="Memeriksa akun…"
              >
                Masuk
              </Button>
            </div>
          </form>

          <section
            aria-label="Akses cepat akun"
            className="space-y-3.5 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-4"
          >
            <div className="space-y-0.5">
              <p className="text-[13px] leading-[18px] font-semibold text-[var(--text-primary)]">
                Akses Cepat Akun
              </p>
              <p className="text-[12px] leading-[18px] text-[var(--text-secondary)]">
                Pilih peran mahasiswa atau petugas untuk masuk langsung ke
                portal yang sesuai.
              </p>
            </div>

            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold tracking-[0.04em] text-[var(--text-secondary)] uppercase">
                Pemohon &amp; Mahasiswa
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {studentProfiles.map((profile, idx) => {
                  const isPendingThis =
                    submitting && activeDemoKey === profile.id;
                  return (
                    <button
                      key={profile.id}
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleStudentLogin(profile)}
                      className={[
                        'flex min-h-[44px] w-full cursor-pointer items-center gap-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-2 text-left transition-colors hover:border-[var(--primary)] hover:bg-[var(--brand-50)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:cursor-not-allowed disabled:opacity-60',
                        idx === studentProfiles.length - 1 ? 'sm:col-span-2' : '',
                      ].join(' ')}
                    >
                      {renderStudentRoleIcon(profile.affiliation_kind)}
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13px] leading-[18px] font-semibold text-[var(--text-primary)]">
                          {isPendingThis
                            ? 'Masuk…'
                            : resolveStudentRoleTitle(profile.affiliation_kind)}
                        </span>
                        <span className="block text-[11px] leading-[15px] text-[var(--text-secondary)]">
                          {profile.full_name} · {profile.affiliation_label}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-3">
              <p className="text-[11px] font-semibold tracking-[0.04em] text-[var(--text-secondary)] uppercase">
                Petugas &amp; Pengelola
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {DEMO_ROLE_OPTIONS.map((option) => {
                  const isPendingThis =
                    submitting && activeDemoKey === option.key;
                  return (
                    <button
                      key={option.key}
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleDemoLogin(option)}
                      className="flex min-h-[44px] w-full cursor-pointer items-center gap-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-2 text-left transition-colors hover:border-[var(--primary)] hover:bg-[var(--brand-50)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {renderDemoRoleIcon(option.role)}
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13px] leading-[18px] font-semibold text-[var(--text-primary)]">
                          {isPendingThis ? 'Masuk…' : option.label}
                        </span>
                        <span className="block text-[11px] leading-[15px] text-[var(--text-secondary)]">
                          {option.scopeHint}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          <div className="border-t border-[var(--border-subtle)] pt-4">
            <button
              type="button"
              onClick={() => openOverlay('access-help', { mode: 'admin' })}
              className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-[14px] font-semibold text-[var(--link)] hover:text-[var(--link-hover)] hover:underline"
            >
              <HelpCircle className="h-4 w-4" aria-hidden="true" />
              <span>Bantuan akses atau reset akun petugas</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function AdminLoginPage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex min-h-[100dvh] items-center justify-center p-6">
          <div className="w-full max-w-[420px] space-y-4 rounded-[var(--radius-xl)] border border-[var(--border-subtle)] bg-[var(--surface)] p-6">
            <Skeleton className="h-7 w-40" />
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
          </div>
        </div>
      }
    >
      <AdminLoginForm />
    </React.Suspense>
  );
}
