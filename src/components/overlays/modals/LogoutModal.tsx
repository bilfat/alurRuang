'use client';

// PRD Ref: M07; Design Ref: §7.2, §13
// Admin logout confirmation modal with dirty-state guard delegation.

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { LogOut } from 'lucide-react';
import { api } from '@/lib/api';
import { AlertBanner, Button } from '@/components/ui';
import {
  clearIntentionalLogout,
  markIntentionalLogout,
} from '@/components/shell/AdminSessionContext';
import { useToast } from '../ToastContext';
import {
  OverlayBody,
  OverlayFooter,
  OverlayHeader,
} from '../OverlayHost';
import type { LogoutModalProps, OverlayInjectedProps } from '../registry';

export function LogoutModal({
  isDirty = false,
  onLoggedOut,
  close,
  replace,
  setPending,
  pending,
}: LogoutModalProps & OverlayInjectedProps) {
  const router = useRouter();
  const { toast } = useToast();
  const cancelRef = React.useRef<HTMLButtonElement>(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (isDirty) {
      replace('dirty-guard', {
        title: 'Perubahan belum disimpan',
        message:
          'Masih ada perubahan yang belum disimpan pada halaman ini. Lanjutkan keluar tanpa menyimpan?',
        stayLabel: 'Tetap di Halaman',
        leaveLabel: 'Lanjutkan Keluar',
        onConfirmLeave: () => {
          replace('logout', { isDirty: false, onLoggedOut });
        },
      });
      return;
    }
    cancelRef.current?.focus();
  }, [isDirty, onLoggedOut, replace]);

  if (isDirty) {
    return (
      <div className="sr-only">
        <OverlayHeader title="Keluar dari akun" />
      </div>
    );
  }

  const handleLogout = async () => {
    setErrorMessage(null);
    setPending(true);
    markIntentionalLogout();
    try {
      await api.auth.logout();
      setPending(false);
      close();
      onLoggedOut?.();
      toast({
        tone: 'info',
        title: 'Sesi petugas berakhir',
        message: 'Anda telah keluar dari dashboard petugas.',
      });
      router.replace('/admin/login');
    } catch {
      clearIntentionalLogout();
      setPending(false);
      setErrorMessage('Gagal mengakhiri sesi. Silakan coba kembali.');
    }
  };

  return (
    <>
      <OverlayHeader
        title="Keluar dari akun petugas?"
        description="Sesi aktif Anda akan diakhiri dan data operasional pada layar akan dibersihkan."
        icon={<LogOut className="h-5 w-5 text-[var(--danger-fg)]" />}
        onClose={close}
        closeDisabled={pending}
      />

      <OverlayBody className="space-y-3">
        {errorMessage ? (
          <AlertBanner
            tone="danger"
            title="Tidak dapat keluar"
            description={errorMessage}
          />
        ) : null}
        <p className="text-[14px] leading-[22px] text-[var(--text-secondary)]">
          Anda perlu login kembali dengan email dan kata sandi petugas untuk
          membuka dashboard operasional.
        </p>
      </OverlayBody>

      <OverlayFooter>
        <Button
          ref={cancelRef}
          variant="secondary"
          onClick={close}
          disabled={pending}
        >
          Batal
        </Button>
        <Button
          variant="danger"
          pending={pending}
          pendingLabel="Mengakhiri sesi…"
          onClick={handleLogout}
        >
          Keluar
        </Button>
      </OverlayFooter>
    </>
  );
}
