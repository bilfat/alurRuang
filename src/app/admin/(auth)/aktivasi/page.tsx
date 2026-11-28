'use client';

// PRD Ref: A02; Design Ref: §12.2
// Single-use account activation / password reset page reading `#token=...`,
// immediately stripping the URL fragment via history.replaceState, never displaying token.

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Check,
  Eye,
  EyeOff,
  HelpCircle,
  KeyRound,
  PanelsTopLeft,
  ShieldAlert,
} from 'lucide-react';
import { api, isApiError } from '@/lib/api';
import { AlertBanner, Button, Card } from '@/components/ui';
import { useOverlay } from '@/components/overlays/OverlayContext';
import { useToast } from '@/components/overlays/ToastContext';

function extractFragmentToken(): string | null {
  if (typeof window === 'undefined') return null;
  const hash = window.location.hash;
  if (!hash || hash.length < 2) return null;
  const params = new URLSearchParams(hash.slice(1));
  const tok = params.get('token')?.trim() ?? '';
  return tok.length > 0 ? tok : null;
}

export default function AdminActivationPage() {
  const router = useRouter();
  const { openOverlay } = useOverlay();
  const { toast } = useToast();

  const [token, setToken] = React.useState<string | null>(null);
  const [checkedHash, setCheckedHash] = React.useState(false);
  const [tokenInvalid, setTokenInvalid] = React.useState(false);

  const [newPassword, setNewPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const [showNew, setShowNew] = React.useState(false);
  const [showConfirm, setShowConfirm] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>(
    {},
  );
  const [bannerError, setBannerError] = React.useState<string | null>(null);

  const baseId = React.useId();
  const consumedHashRef = React.useRef(false);

  React.useEffect(() => {
    if (consumedHashRef.current) return;
    consumedHashRef.current = true;

    const extracted = extractFragmentToken();
    if (window.location.hash) {
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}${window.location.search}`,
      );
    }
    if (!extracted) {
      setTokenInvalid(true);
    } else {
      setToken(extracted);
    }
    setCheckedHash(true);
  }, []);

  const hasMinLen = newPassword.length >= 8;
  const hasMixedCase = /[a-z]/.test(newPassword) && /[A-Z]/.test(newPassword);
  const hasNumberOrSymbol = /[\d\W]/.test(newPassword);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!token) {
      setTokenInvalid(true);
      return;
    }

    const nextErrors: Record<string, string> = {};
    if (newPassword.length < 8) {
      nextErrors.new_password = 'Kata sandi baru minimal 8 karakter.';
    }
    if (confirmPassword !== newPassword) {
      nextErrors.confirm_password = 'Konfirmasi kata sandi tidak cocok.';
    }
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setBannerError(null);
    setSubmitting(true);

    try {
      await api.auth.activate({
        token,
        new_password: newPassword,
      });
      setToken(null);
      toast({
        tone: 'success',
        title: 'Akun petugas berhasil diaktifkan',
        message: 'Silakan login menggunakan email dan kata sandi baru Anda.',
      });
      router.replace('/admin/login');
    } catch (err: unknown) {
      setSubmitting(false);
      if (isApiError(err)) {
        if (err.status === 400 || err.status === 404) {
          setToken(null);
          setTokenInvalid(true);
          return;
        }
        if (err.field_errors) {
          setFieldErrors(err.field_errors);
        }
        setBannerError(err.message);
      } else {
        setBannerError(
          'Tidak dapat memproses aktivasi akun saat ini. Silakan coba kembali.',
        );
      }
    }
  };

  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center px-4 py-10 sm:px-6">
      <div className="w-full max-w-[480px] space-y-6">
        <div className="flex items-center justify-between">
          <Link
            href="/admin/login"
            className="inline-flex min-h-[44px] items-center gap-2 text-[14px] font-semibold text-[var(--text-secondary)] no-underline hover:text-[var(--primary)]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Kembali ke Login Petugas</span>
          </Link>

          <span className="inline-flex items-center gap-2">
            <span
              className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--brand-700)] text-[var(--white)]"
              aria-hidden="true"
            >
              <PanelsTopLeft className="h-4 w-4" />
            </span>
            <span className="font-heading text-[18px] font-bold tracking-[-0.035em] text-[var(--brand-700)]">
              AlurRuang
            </span>
          </span>
        </div>

        <Card padding="lg" elevated>
          {!checkedHash ? (
            <p className="py-6 text-center text-[14px] text-[var(--text-secondary)]">
              Memeriksa tautan aktivasi…
            </p>
          ) : tokenInvalid ? (
            <div className="space-y-5">
              <div className="flex items-start gap-3">
                <span
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--danger-bg)] text-[var(--danger-fg)]"
                  aria-hidden="true"
                >
                  <ShieldAlert className="h-5 w-5" />
                </span>
                <div className="space-y-1">
                  <h1 className="heading-3 text-[var(--text-primary)]">
                    Tautan aktivasi tidak valid atau kedaluwarsa
                  </h1>
                  <p className="text-[14px] leading-[22px] text-[var(--text-secondary)]">
                    Tautan aktivasi hanya dapat digunakan satu kali dan memiliki
                    masa berlaku terbatas. Hubungi Super Admin untuk menerbitkan
                    tautan aktivasi baru.
                  </p>
                </div>
              </div>

              <div className="flex flex-col gap-2.5 sm:flex-row">
                <Button
                  variant="secondary"
                  leadingIcon={<HelpCircle className="h-4 w-4" />}
                  onClick={() => openOverlay('access-help', { mode: 'admin' })}
                >
                  Bantuan Akses
                </Button>
                <Link
                  href="/admin/login"
                  className="btn btn-primary min-h-[44px] flex-1 text-[14px]"
                >
                  Ke Halaman Login
                </Link>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} noValidate className="space-y-5">
              <div className="flex items-start gap-3">
                <span
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--brand-50)] text-[var(--brand-700)]"
                  aria-hidden="true"
                >
                  <KeyRound className="h-5 w-5" />
                </span>
                <div className="space-y-1">
                  <h1 className="heading-3 text-[var(--text-primary)]">
                    Aktivasi & Atur Kata Sandi Petugas
                  </h1>
                  <p className="text-[14px] leading-[22px] text-[var(--text-secondary)]">
                    Buat kata sandi baru untuk mengaktifkan akun petugas Anda.
                    Tautan aktivasi ini hanya berlaku satu kali.
                  </p>
                </div>
              </div>

              {bannerError ? (
                <AlertBanner
                  tone="danger"
                  title="Aktivasi gagal"
                  description={bannerError}
                />
              ) : null}

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor={`${baseId}-new`}
                  className="text-[14px] font-semibold text-[var(--text-primary)]"
                >
                  Kata sandi baru
                  <span
                    className="ml-1 text-[var(--danger-fg)]"
                    aria-hidden="true"
                  >
                    *
                  </span>
                </label>
                <div className="relative flex items-center">
                  <input
                    id={`${baseId}-new`}
                    type={showNew ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => {
                      setNewPassword(e.target.value);
                      if (fieldErrors.new_password) {
                        setFieldErrors((prev) => ({
                          ...prev,
                          new_password: '',
                        }));
                      }
                    }}
                    aria-invalid={Boolean(fieldErrors.new_password) || undefined}
                    disabled={submitting}
                    className="field pr-12 text-[16px] md:text-[14px]"
                  />
                  <button
                    type="button"
                    aria-label={
                      showNew
                        ? 'Sembunyikan kata sandi baru'
                        : 'Tampilkan kata sandi baru'
                    }
                    onClick={() => setShowNew((v) => !v)}
                    disabled={submitting}
                    className="absolute right-0 inline-flex h-[44px] w-[44px] cursor-pointer items-center justify-center rounded-[var(--radius-md)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    {showNew ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                {fieldErrors.new_password ? (
                  <p role="alert" className="text-[13px] text-[var(--danger-fg)]">
                    {fieldErrors.new_password}
                  </p>
                ) : null}
              </div>

              <ul className="space-y-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-3 text-[12px] text-[var(--text-secondary)]">
                <li className="flex items-center gap-2">
                  <Check
                    className={`h-3.5 w-3.5 ${
                      hasMinLen
                        ? 'text-[var(--success-fg)]'
                        : 'text-[var(--slate-400)]'
                    }`}
                    aria-hidden="true"
                  />
                  <span>Minimal 8 karakter</span>
                </li>
                <li className="flex items-center gap-2">
                  <Check
                    className={`h-3.5 w-3.5 ${
                      hasMixedCase
                        ? 'text-[var(--success-fg)]'
                        : 'text-[var(--slate-400)]'
                    }`}
                    aria-hidden="true"
                  />
                  <span>Disarankan kombinasi huruf besar dan kecil</span>
                </li>
                <li className="flex items-center gap-2">
                  <Check
                    className={`h-3.5 w-3.5 ${
                      hasNumberOrSymbol
                        ? 'text-[var(--success-fg)]'
                        : 'text-[var(--slate-400)]'
                    }`}
                    aria-hidden="true"
                  />
                  <span>Disarankan mengandung angka atau simbol</span>
                </li>
              </ul>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor={`${baseId}-confirm`}
                  className="text-[14px] font-semibold text-[var(--text-primary)]"
                >
                  Konfirmasi kata sandi baru
                  <span
                    className="ml-1 text-[var(--danger-fg)]"
                    aria-hidden="true"
                  >
                    *
                  </span>
                </label>
                <div className="relative flex items-center">
                  <input
                    id={`${baseId}-confirm`}
                    type={showConfirm ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      if (fieldErrors.confirm_password) {
                        setFieldErrors((prev) => ({
                          ...prev,
                          confirm_password: '',
                        }));
                      }
                    }}
                    aria-invalid={
                      Boolean(fieldErrors.confirm_password) || undefined
                    }
                    disabled={submitting}
                    className="field pr-12 text-[16px] md:text-[14px]"
                  />
                  <button
                    type="button"
                    aria-label={
                      showConfirm
                        ? 'Sembunyikan konfirmasi kata sandi'
                        : 'Tampilkan konfirmasi kata sandi'
                    }
                    onClick={() => setShowConfirm((v) => !v)}
                    disabled={submitting}
                    className="absolute right-0 inline-flex h-[44px] w-[44px] cursor-pointer items-center justify-center rounded-[var(--radius-md)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    {showConfirm ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                {fieldErrors.confirm_password ? (
                  <p role="alert" className="text-[13px] text-[var(--danger-fg)]">
                    {fieldErrors.confirm_password}
                  </p>
                ) : null}
              </div>

              <Button
                type="submit"
                variant="primary"
                size="lg"
                fullWidth
                pending={submitting}
                pendingLabel="Mengaktifkan akun…"
              >
                Aktifkan Akun & Simpan Kata Sandi
              </Button>
            </form>
          )}
        </Card>
      </div>
    </div>
  );
}
