'use client';

// PRD Ref: L06, L08, L09, F06, F08, F09, M23; Design Ref: §4.3, §12.4, §12.5, §13
// Dual-mode wide right slide-over drawer (720px) wrapping shared BuildingFormView,
// RoomFormView, and RoomRulesEditor with a "Buka halaman penuh" link and M23 dirty guard.

import * as React from 'react';
import { useRouter } from 'next/navigation';
import {
  Building2,
  DoorOpen,
  ExternalLink,
  SlidersVertical,
  TriangleAlert,
} from 'lucide-react';
import { BuildingFormView } from '@/components/facilities/BuildingFormView';
import { RoomFormView } from '@/components/facilities/RoomFormView';
import { RoomRulesEditor } from '@/components/facilities/RoomRulesEditor';
import { Button } from '@/components/ui';
import { useOverlay } from '../OverlayContext';
import { OverlayBody, OverlayHeader } from '../OverlayHost';
import type {
  MasterFormDrawerMode,
  MasterFormDrawerProps,
  OverlayInjectedProps,
} from '../registry';

function getDrawerMeta(
  mode: MasterFormDrawerMode,
  basePath: string,
  buildingId?: string,
  roomId?: string,
  initialBuildingId?: string,
): {
  title: string;
  description: string;
  fullPageHref: string;
  icon: React.ReactNode;
} {
  switch (mode) {
    case 'building-create':
      return {
        title: 'Tambah gedung baru',
        description:
          'Isi data gedung baru dalam cakupan Anda atau buka halaman penuh.',
        fullPageHref: `${basePath}/gedung/baru`,
        icon: <Building2 className="h-5 w-5 text-[var(--primary)]" />,
      };
    case 'building-edit':
      return {
        title: 'Edit data gedung',
        description:
          'Perbarui informasi gedung atau buka halaman detail untuk melihat ruangan, pengajuan, dan kalender.',
        fullPageHref: `${basePath}/gedung/${buildingId ?? ''}`,
        icon: <Building2 className="h-5 w-5 text-[var(--primary)]" />,
      };
    case 'room-create':
      return {
        title: 'Tambah ruangan baru',
        description:
          'Daftarkan ruangan baru lengkap dengan kapasitas dan fasilitasnya.',
        fullPageHref: `${basePath}/ruangan/baru${
          initialBuildingId
            ? `?building=${encodeURIComponent(initialBuildingId)}`
            : ''
        }`,
        icon: <DoorOpen className="h-5 w-5 text-[var(--primary)]" />,
      };
    case 'room-edit':
      return {
        title: 'Edit data ruangan',
        description:
          'Perbarui profil, kapasitas, fasilitas, dan status publikasi ruangan.',
        fullPageHref: `${basePath}/ruangan/${roomId ?? ''}`,
        icon: <DoorOpen className="h-5 w-5 text-[var(--primary)]" />,
      };
    case 'room-rules':
      return {
        title: 'Aturan & jam operasional',
        description:
          'Atur jam buka WIB, lead time, jeda antar kegiatan, kategori pemohon, dan dokumen persyaratan.',
        fullPageHref: `${basePath}/ruangan/${roomId ?? ''}/aturan`,
        icon: <SlidersVertical className="h-5 w-5 text-[var(--primary)]" />,
      };
  }
}

export function MasterFormDrawer({
  mode,
  roleMode,
  basePath,
  buildingId,
  roomId,
  initialBuildingId,
  activeBuildingId,
  activeFacultyId,
  onDirtyChange,
  onSaved,
  close,
  pending,
}: MasterFormDrawerProps & OverlayInjectedProps) {
  const router = useRouter();
  const { setCloseGuard } = useOverlay();
  const [isDirty, setIsDirty] = React.useState(false);
  const [pendingLeaveAction, setPendingLeaveAction] = React.useState<
    null | 'close' | 'fullpage'
  >(null);
  const stayButtonRef = React.useRef<HTMLButtonElement>(null);

  const effectiveInitialBuildingId = initialBuildingId ?? activeBuildingId;

  const meta = React.useMemo(
    () =>
      getDrawerMeta(
        mode,
        basePath,
        buildingId,
        roomId,
        effectiveInitialBuildingId,
      ),
    [mode, basePath, buildingId, roomId, effectiveInitialBuildingId],
  );

  // Focus safe "Tetap di Formulir" button whenever M23 dirty guard opens
  React.useEffect(() => {
    if (pendingLeaveAction) {
      stayButtonRef.current?.focus();
    }
  }, [pendingLeaveAction]);

  // Protect Escape / backdrop dismissal when dirty, and clean up guard + parent dirty flag on unmount
  React.useEffect(() => {
    if (isDirty) {
      setCloseGuard(() => {
        setPendingLeaveAction('close');
        return false;
      });
    } else {
      setCloseGuard(null);
    }
  }, [isDirty, setCloseGuard]);

  React.useEffect(() => {
    return () => {
      setCloseGuard(null);
      onDirtyChange?.(false);
    };
  }, [setCloseGuard, onDirtyChange]);

  const handleDirtyChange = React.useCallback(
    (dirty: boolean) => {
      setIsDirty(dirty);
      onDirtyChange?.(dirty);
    },
    [onDirtyChange],
  );

  const requestClose = React.useCallback(() => {
    if (pending) return;
    if (isDirty) {
      setPendingLeaveAction('close');
      return;
    }
    setCloseGuard(null);
    close();
  }, [pending, isDirty, setCloseGuard, close]);

  const requestFullPage = React.useCallback(() => {
    if (pending) return;
    if (isDirty) {
      setPendingLeaveAction('fullpage');
      return;
    }
    setCloseGuard(null);
    close();
    router.push(meta.fullPageHref);
  }, [pending, isDirty, setCloseGuard, close, router, meta.fullPageHref]);

  const confirmLeave = () => {
    const action = pendingLeaveAction;
    setPendingLeaveAction(null);
    setCloseGuard(null);
    handleDirtyChange(false);
    close();
    if (action === 'fullpage') {
      router.push(meta.fullPageHref);
    }
  };

  const handleSaved = React.useCallback(() => {
    setCloseGuard(null);
    handleDirtyChange(false);
    onSaved?.();
    close();
  }, [setCloseGuard, handleDirtyChange, onSaved, close]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <OverlayHeader
        title={meta.title}
        description={meta.description}
        icon={meta.icon}
        onClose={requestClose}
        closeDisabled={pending}
        trailing={
          <button
            type="button"
            onClick={requestFullPage}
            disabled={pending}
            className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border-control)] bg-[var(--surface)] px-3 py-1.5 text-[13px] font-medium text-[var(--primary)] transition-colors hover:bg-[var(--surface-hover)] disabled:cursor-not-allowed disabled:opacity-50 md:min-h-[36px]"
          >
            <span>Buka halaman penuh</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        }
      />

      {/* Inline M23 Dirty Guard preserving mounted form state when user chooses to stay */}
      {pendingLeaveAction ? (
        <div
          role="alertdialog"
          aria-labelledby="drawer-dirty-title"
          aria-describedby="drawer-dirty-desc"
          className="shrink-0 border-b border-[var(--warning-border)]/50 bg-[var(--warning-bg)] px-4 py-3.5 sm:px-6"
        >
          <div className="flex items-start gap-3">
            <TriangleAlert
              className="mt-0.5 h-5 w-5 shrink-0 text-[var(--warning-fg)]"
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1 space-y-2.5">
              <div>
                <p
                  id="drawer-dirty-title"
                  className="m-0 text-[14px] font-semibold text-[var(--text-primary)]"
                >
                  Perubahan belum disimpan
                </p>
                <p
                  id="drawer-dirty-desc"
                  className="mt-0.5 mb-0 text-[13px] leading-[20px] text-[var(--text-secondary)]"
                >
                  Anda memiliki perubahan yang belum disimpan. Jika meninggalkan
                  panel ini, isian yang belum dikirim akan hilang dan data yang
                  sudah tersimpan tidak terhapus.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  ref={stayButtonRef}
                  variant="primary"
                  size="sm"
                  onClick={() => setPendingLeaveAction(null)}
                >
                  Tetap di Formulir
                </Button>
                <Button variant="danger" size="sm" onClick={confirmLeave}>
                  Keluar Tanpa Menyimpan
                </Button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <OverlayBody>
        {mode === 'building-create' || mode === 'building-edit' ? (
          <BuildingFormView
            roleMode={roleMode}
            buildingId={mode === 'building-edit' ? buildingId : undefined}
            basePath={basePath}
            activeBuildingId={activeBuildingId}
            activeFacultyId={activeFacultyId}
            inDrawer
            onSuccess={handleSaved}
            onCancel={requestClose}
            onDirtyChange={handleDirtyChange}
          />
        ) : mode === 'room-create' || mode === 'room-edit' ? (
          <RoomFormView
            roleMode={roleMode}
            roomId={mode === 'room-edit' ? roomId : undefined}
            initialBuildingId={effectiveInitialBuildingId}
            activeBuildingId={activeBuildingId}
            activeFacultyId={activeFacultyId}
            basePath={basePath}
            inDrawer
            onSuccess={handleSaved}
            onCancel={requestClose}
            onDirtyChange={handleDirtyChange}
          />
        ) : roomId ? (
          <RoomRulesEditor
            roleMode={roleMode}
            roomId={roomId}
            activeBuildingId={activeBuildingId}
            activeFacultyId={activeFacultyId}
            basePath={basePath}
            inDrawer
            onSuccess={handleSaved}
            onCancel={requestClose}
            onDirtyChange={handleDirtyChange}
          />
        ) : null}
      </OverlayBody>
    </div>
  );
}
