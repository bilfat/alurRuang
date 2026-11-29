'use client';

// PRD Ref: M04; Design Ref: §8.4, §10, §13
// Public calendar slot detail modal: displays strictly anonymous availability state,
// WIB interval, and action to start an application (routed through M02 if pending overlap exists).

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Ban,
  Building2,
  CalendarCheck,
  CalendarPlus,
  Clock,
  ExternalLink,
  Info,
  Lock,
  TriangleAlert,
} from 'lucide-react';
import {
  extractWibDateAndTime,
  formatWibInterval,
} from '@/lib/ui/date-time';
import { AlertBanner, Button, ToneBadge } from '@/components/ui';
import {
  OverlayBody,
  OverlayFooter,
  OverlayHeader,
} from '../OverlayHost';
import type {
  OverlayInjectedProps,
  PublicSlotModalProps,
} from '../registry';

function buildApplyUrl(
  roomId: string,
  startIso: string,
  endIso: string,
): string {
  const startParts = extractWibDateAndTime(startIso);
  const endParts = extractWibDateAndTime(endIso);
  const params = new URLSearchParams();
  params.set('room', roomId);
  if (startParts && endParts) {
    params.set('date', startParts.date);
    params.set('start', startParts.time);
    params.set('end', endParts.time);
  }
  return `/pengajuan/baru?${params.toString()}`;
}

export function PublicSlotModal({
  roomId,
  roomName,
  roomSlug,
  buildingName,
  facilityType,
  startIso,
  endIso,
  state,
  pendingCount = 0,
  publicLabel,
  close,
  replace,
  pending,
}: PublicSlotModalProps & OverlayInjectedProps) {
  const router = useRouter();
  const intervalText = formatWibInterval(startIso, endIso);
  const applyUrl = buildApplyUrl(roomId, startIso, endIso);

  const canApply = state === 'AVAILABLE' || state === 'PENDING';
  const hasPending = state === 'PENDING';

  const statusMeta = (() => {
    switch (state) {
      case 'AVAILABLE':
        return {
          tone: 'success' as const,
          icon: 'Check' as const,
          label: 'Tersedia',
          headerIcon: <CalendarPlus className="h-5 w-5 text-[var(--primary)]" />,
          bannerTone: 'info' as const,
          bannerTitle: 'Slot dapat diajukan',
          bannerDesc:
            'Belum ada jadwal tetap pada rentang waktu ini. Ruangan baru resmi terkunci setelah pengajuan Anda dikonfirmasi pengelola.',
        };
      case 'PENDING':
        return {
          tone: 'warning' as const,
          icon: 'TriangleAlert' as const,
          label:
            pendingCount > 0
              ? `Ada pengajuan (${pendingCount})`
              : 'Ada pengajuan bersaing',
          headerIcon: <TriangleAlert className="h-5 w-5 text-[var(--warning-fg)]" />,
          bannerTone: 'warning' as const,
          bannerTitle:
            pendingCount > 0
              ? `Terdapat ${pendingCount} pengajuan lain yang masih diproses`
              : 'Terdapat pengajuan lain yang masih diproses',
          bannerDesc:
            'Pengajuan yang menunggu persetujuan belum mengunci ruangan. Anda tetap dapat mengajukan peminjaman pada slot ini, atau memilih waktu lain yang kosong.',
        };
      case 'CONFIRMED':
        return {
          tone: 'success' as const,
          icon: 'CalendarCheck' as const,
          label: 'Terpesan',
          headerIcon: <CalendarCheck className="h-5 w-5 text-[var(--success-fg)]" />,
          bannerTone: 'neutral' as const,
          bannerTitle: 'Slot sudah terpesan tetap',
          bannerDesc:
            'Rentang waktu ini sudah terisi jadwal terkonfirmasi. Demi privasi, identitas pemohon dan nama kegiatan tidak ditampilkan pada kalender publik.',
        };
      case 'BLOCKED':
        return {
          tone: 'unavailable' as const,
          icon: 'Ban' as const,
          label: publicLabel || 'Tidak tersedia',
          headerIcon: <Ban className="h-5 w-5 text-[var(--unavailable-fg)]" />,
          bannerTone: 'neutral' as const,
          bannerTitle: 'Slot tidak tersedia untuk peminjaman',
          bannerDesc:
            publicLabel && publicLabel !== 'Tidak tersedia'
              ? `Pengelola menandai slot ini sebagai tidak tersedia (${publicLabel}). Pilih waktu atau ruangan lain.`
              : 'Slot ini diblokir sementara oleh pengelola fasilitas. Pilih rentang waktu atau ruangan lain.',
        };
      case 'CLOSED':
        return {
          tone: 'neutral' as const,
          icon: 'Ban' as const,
          label: 'Di luar jam operasional',
          headerIcon: <Lock className="h-5 w-5 text-[var(--text-secondary)]" />,
          bannerTone: 'neutral' as const,
          bannerTitle: 'Ruangan tutup pada jam ini',
          bannerDesc:
            'Slot berada di luar jam operasional ruangan. Periksa tabel jam operasional pada halaman detail fasilitas.',
        };
      case 'PAST':
      default:
        return {
          tone: 'neutral' as const,
          icon: 'Clock' as const,
          label: 'Waktu telah berlalu',
          headerIcon: <Clock className="h-5 w-5 text-[var(--text-secondary)]" />,
          bannerTone: 'neutral' as const,
          bannerTitle: 'Jadwal sudah lewat',
          bannerDesc:
            'Peminjaman hanya dapat diajukan untuk tanggal dan waktu di masa mendatang (zona waktu WIB).',
        };
    }
  })();

  const handleApplyClick = () => {
    if (!canApply) return;
    if (hasPending) {
      replace('conflict-warning', {
        variant: 'POTENTIAL',
        roomName,
        buildingName,
        startIso,
        endIso,
        pendingCount: pendingCount > 0 ? pendingCount : 1,
        onProceed: () => {
          router.push(applyUrl);
        },
        onChooseOther: () => {},
      });
      return;
    }
    close();
    router.push(applyUrl);
  };

  return (
    <>
      <OverlayHeader
        title="Detail Ketersediaan Slot"
        description="Informasi jadwal publik bersifat anonim tanpa data pribadi pemohon."
        icon={statusMeta.headerIcon}
        onClose={close}
        closeDisabled={pending}
      />

      <OverlayBody className="space-y-4">
        <div className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 space-y-1">
              <p className="text-[15px] leading-[22px] font-semibold text-[var(--text-primary)]">
                {roomName}
              </p>
              <p className="flex items-center gap-1.5 text-[13px] text-[var(--text-secondary)]">
                <Building2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {buildingName} ·{' '}
                  {facilityType === 'PUBLIC'
                    ? 'Fasilitas Umum'
                    : 'Fasilitas Fakultas'}
                </span>
              </p>
            </div>
            <ToneBadge
              tone={statusMeta.tone}
              icon={statusMeta.icon}
              label={statusMeta.label}
            />
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
            <p className="tabular flex items-center gap-2 text-[13px] font-medium text-[var(--text-primary)]">
              <Clock className="h-4 w-4 shrink-0 text-[var(--primary)]" aria-hidden="true" />
              <span>{intervalText}</span>
            </p>
            <span className="text-[12px] text-[var(--text-secondary)]">
              Asia/Jakarta (WIB)
            </span>
          </div>
        </div>

        <AlertBanner
          tone={statusMeta.bannerTone}
          title={statusMeta.bannerTitle}
          description={statusMeta.bannerDesc}
        />

        {/* Compact legend reference */}
        <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface)] p-3.5">
          <p className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--text-secondary)]">
            <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Keterangan status ketersediaan publik</span>
          </p>
          <ul className="mt-2 grid grid-cols-1 gap-1.5 text-[12px] leading-[18px] text-[var(--text-secondary)] sm:grid-cols-2">
            <li>
              <strong className="text-[var(--text-primary)]">Tersedia:</strong>{' '}
              belum ada jadwal tetap atau pengajuan aktif.
            </li>
            <li>
              <strong className="text-[var(--text-primary)]">Ada pengajuan:</strong>{' '}
              sedang diproses, belum terkunci.
            </li>
            <li>
              <strong className="text-[var(--text-primary)]">Terpesan:</strong>{' '}
              sudah terkonfirmasi tetap.
            </li>
            <li>
              <strong className="text-[var(--text-primary)]">Tidak tersedia:</strong>{' '}
              diblokir operasional atau tutup.
            </li>
          </ul>
        </div>
      </OverlayBody>

      <OverlayFooter className="sm:justify-between">
        <Link
          href={`/fasilitas/${roomSlug}`}
          onClick={close}
          className="btn btn-ghost min-h-[44px] px-3 py-2 text-[14px]"
        >
          <ExternalLink className="h-4 w-4" aria-hidden="true" />
          <span>Lihat Detail Fasilitas</span>
        </Link>

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
          <Button variant="secondary" onClick={close}>
            Tutup
          </Button>
          <Button
            variant="primary"
            disabled={!canApply}
            onClick={handleApplyClick}
          >
            Ajukan Peminjaman
          </Button>
        </div>
      </OverlayFooter>
    </>
  );
}
