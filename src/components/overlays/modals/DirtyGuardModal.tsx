'use client';

// PRD Ref: M23; Design Ref: §4.3, §7.1, §7.2, §13
// Unsaved changes / dirty navigation guard modal with safe initial focus on stay button.

import * as React from 'react';
import { TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui';
import {
  OverlayBody,
  OverlayFooter,
  OverlayHeader,
} from '../OverlayHost';
import type { DirtyGuardModalProps, OverlayInjectedProps } from '../registry';

export function DirtyGuardModal({
  title = 'Perubahan belum disimpan',
  message = 'Anda memiliki perubahan yang belum disimpan. Jika meninggalkan halaman ini, isian yang belum dikirim akan hilang dan data yang sudah tersimpan tidak terhapus.',
  stayLabel = 'Tetap di Halaman',
  leaveLabel = 'Keluar Tanpa Menyimpan',
  onConfirmLeave,
  onStay,
  close,
  pending,
}: DirtyGuardModalProps & OverlayInjectedProps) {
  const stayRef = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    stayRef.current?.focus();
  }, []);

  return (
    <>
      <OverlayHeader
        title={title}
        icon={<TriangleAlert className="h-5 w-5 text-[var(--warning-fg)]" />}
        onClose={() => {
          close();
          onStay?.();
        }}
        closeDisabled={pending}
      />

      <OverlayBody>
        <p className="text-[14px] leading-[22px] text-[var(--text-secondary)]">
          {message}
        </p>
      </OverlayBody>

      <OverlayFooter>
        <Button
          variant="danger"
          onClick={() => {
            close();
            onConfirmLeave();
          }}
        >
          {leaveLabel}
        </Button>
        <Button
          ref={stayRef}
          variant="primary"
          onClick={() => {
            close();
            onStay?.();
          }}
        >
          {stayLabel}
        </Button>
      </OverlayFooter>
    </>
  );
}
