'use client';

// PRD Ref: M27; Design Ref: §12.2, §13
// Admin change password modal with show/hide toggles and strength hints.

import * as React from 'react';
import { Check, Eye, EyeOff, KeyRound } from 'lucide-react';
import { api, isApiError } from '@/lib/api';
import { AlertBanner, Button } from '@/components/ui';
import { useToast } from '../ToastContext';
import {
  OverlayBody,
  OverlayFooter,
  OverlayHeader,
} from '../OverlayHost';
import type {
  ChangePasswordModalProps,
  OverlayInjectedProps,
} from '../registry';

function PasswordField({
  id,
  label,
  value,
  onChange,
  error,
  autoComplete,
  disabled,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (next: string) => void;
  error?: string;
  autoComplete: string;
  disabled: boolean;
}) {
  const [visible, setVisible] = React.useState(false);

  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor={id}
        className="text-[14px] leading-[20px] font-semibold text-[var(--text-primary)]"
      >
        {label}
        <span className="ml-1 text-[var(--danger-fg)]" aria-hidden="true">
          *
        </span>
      </label>
      <div className="relative flex items-center">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          disabled={disabled}
          className="field pr-12 text-[16px] md:text-[14px]"
        />
        <button
          type="button"
          aria-label={visible ? `Sembunyikan ${label}` : `Tampilkan ${label}`}
          onClick={() => setVisible((v) => !v)}
          disabled={disabled}
          className="absolute right-0 inline-flex h-[44px] w-[44px] cursor-pointer items-center justify-center rounded-[var(--radius-md)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          {visible ? (
            <EyeOff className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Eye className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </div>
      {error ? (
        <p
          id={`${id}-error`}
          role="alert"
          className="text-[13px] leading-[20px] text-[var(--danger-fg)]"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function ChangePasswordModal({
  onSuccess,
  close,
  setPending,
  pending,
}: ChangePasswordModalProps & OverlayInjectedProps) {
  const { toast } = useToast();
  const baseId = React.useId();

  const [currentPassword, setCurrentPassword] = React.useState('');
  const [newPassword, setNewPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [bannerError, setBannerError] = React.useState<string | null>(null);

  const hasMinLen = newPassword.length >= 8;
  const hasMixedCase = /[a-z]/.test(newPassword) && /[A-Z]/.test(newPassword);
  const hasNumberOrSymbol = /[\d\W]/.test(newPassword);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const nextErrors: Record<string, string> = {};
    if (!currentPassword) {
      nextErrors.current_password = 'Kata sandi saat ini wajib diisi.';
    }
    if (newPassword.length < 8) {
      nextErrors.new_password = 'Kata sandi baru minimal 8 karakter.';
    }
    if (confirmPassword !== newPassword) {
      nextErrors.confirm_password = 'Konfirmasi kata sandi tidak cocok.';
    }
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    setBannerError(null);
    setPending(true);

    try {
      await api.auth.changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
      setPending(false);
      close();
      toast({
        tone: 'success',
        title: 'Kata sandi diperbarui',
        message: 'Kata sandi akun petugas berhasil diganti.',
      });
      onSuccess?.();
    } catch (err: unknown) {
      setPending(false);
      if (isApiError(err)) {
        if (err.field_errors) {
          setErrors(err.field_errors);
        }
        setBannerError(err.message);
      } else {
        setBannerError('Gagal memperbarui kata sandi. Silakan coba kembali.');
      }
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="flex min-h-0 flex-1 flex-col"
    >
      <OverlayHeader
        title="Ubah kata sandi"
        description="Gunakan kombinasi kata sandi yang kuat dan tidak digunakan di layanan lain."
        icon={<KeyRound className="h-5 w-5 text-[var(--primary)]" />}
        onClose={close}
        closeDisabled={pending}
      />

      <OverlayBody className="space-y-4">
        {bannerError ? (
          <AlertBanner
            tone="danger"
            title="Perubahan kata sandi gagal"
            description={bannerError}
          />
        ) : null}

        <PasswordField
          id={`${baseId}-current`}
          label="Kata sandi saat ini"
          value={currentPassword}
          onChange={(v) => {
            setCurrentPassword(v);
            setErrors((prev) => ({ ...prev, current_password: '' }));
          }}
          error={errors.current_password || undefined}
          autoComplete="current-password"
          disabled={pending}
        />

        <PasswordField
          id={`${baseId}-new`}
          label="Kata sandi baru"
          value={newPassword}
          onChange={(v) => {
            setNewPassword(v);
            setErrors((prev) => ({ ...prev, new_password: '' }));
          }}
          error={errors.new_password || undefined}
          autoComplete="new-password"
          disabled={pending}
        />

        <ul className="space-y-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-3 text-[12px] text-[var(--text-secondary)]">
          <li className="flex items-center gap-2">
            <Check
              className={`h-3.5 w-3.5 ${
                hasMinLen ? 'text-[var(--success-fg)]' : 'text-[var(--slate-400)]'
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
            <span>Disarankan huruf besar dan kecil</span>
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
            <span>Disarankan angka atau simbol</span>
          </li>
        </ul>

        <PasswordField
          id={`${baseId}-confirm`}
          label="Konfirmasi kata sandi baru"
          value={confirmPassword}
          onChange={(v) => {
            setConfirmPassword(v);
            setErrors((prev) => ({ ...prev, confirm_password: '' }));
          }}
          error={errors.confirm_password || undefined}
          autoComplete="new-password"
          disabled={pending}
        />
      </OverlayBody>

      <OverlayFooter>
        <Button variant="secondary" onClick={close} disabled={pending}>
          Batal
        </Button>
        <Button
          type="submit"
          variant="primary"
          pending={pending}
          pendingLabel="Menyimpan…"
        >
          Simpan Kata Sandi
        </Button>
      </OverlayFooter>
    </form>
  );
}
