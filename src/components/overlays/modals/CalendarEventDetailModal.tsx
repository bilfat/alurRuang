'use client';

// PRD Ref: M16, D04, L04, F04, L12, F12, T60; Design Ref: §8.4, §12.3–12.5, §13
// Role-aware calendar event detail modal:
// - Ditmawa: strictly read-only (zero edit/delete controls)
// - LOGAS/Faculty: never edits confirmed bookings directly (T60); supports edit/delete
//   callbacks strictly for BLOCK/EXTERNAL; anonymous aggregate only for pre-stage-2 LOGAS pending demand.

import * as React from 'react';
import Link from 'next/link';
import {
  Ban,
  CalendarCheck,
  Clock,
  ExternalLink,
  Globe,
  Pencil,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import { formatWibDateTime, formatWibInterval } from '@/lib/ui/date-time';
import {
  AlertBanner,
  Button,
  KeyValueList,
  ToneBadge,
  type KeyValueItem,
} from '@/components/ui';
import {
  OverlayBody,
  OverlayFooter,
  OverlayHeader,
} from '../OverlayHost';
import type {
  CalendarEventDetailModalProps,
  OverlayInjectedProps,
} from '../registry';
import type { StatusTone } from '@/types/domain';

const BLOCK_CATEGORY_LABELS: Record<string, string> = {
  MAINTENANCE: 'Pemeliharaan / Perawatan',
  KULIAH: 'Jadwal Perkuliahan',
  INTERNAL_EVENT: 'Kegiatan Internal Kampus',
  OTHER: 'Keperluan Operasional Lainnya',
};

function getKindMeta(
  kind: CalendarEventDetailModalProps['kind'],
  isAnonymousPending: boolean,
): {
  title: string;
  badgeLabel: string;
  tone: StatusTone;
  sourceLabel: string;
} {
  if (kind === 'REQUEST') {
    return {
      title: 'Detail Booking Terkonfirmasi',
      badgeLabel: 'Booking terkonfirmasi',
      tone: 'success',
      sourceLabel: 'Pengajuan AlurRuang',
    };
  }
  if (kind === 'EXTERNAL') {
    return {
      title: 'Detail Jadwal Eksternal',
      badgeLabel: 'Jadwal eksternal',
      tone: 'info',
      sourceLabel: 'Jadwal Eksternal / Non-Pengajuan',
    };
  }
  if (kind === 'BLOCK') {
    return {
      title: 'Detail Blokir Ruangan',
      badgeLabel: 'Blokir ruangan',
      tone: 'unavailable',
      sourceLabel: 'Blokir Operasional',
    };
  }
  return {
    title: isAnonymousPending
      ? 'Permintaan Tahap Surat (Anonim)'
      : 'Detail Pengajuan Menunggu',
    badgeLabel: 'Menunggu keputusan',
    tone: 'warning',
    sourceLabel: isAnonymousPending
      ? 'Permintaan pra-tahap gedung (agregat anonim)'
      : 'Pengajuan aktif menunggu keputusan',
  };
}

export function CalendarEventDetailModal({
  roleMode,
  kind,
  entry,
  pendingItem,
  roomName,
  buildingName,
  applicationHref,
  conflictHref,
  onOpenApplication,
  onOpenConflict,
  onEditBlock,
  onEditExternal,
  onDeleteEntry,
  close,
  pending,
}: CalendarEventDetailModalProps & OverlayInjectedProps) {
  const isAnonymousPending =
    kind === 'PENDING' && Boolean(pendingItem?.anonymous_only);
  const isDitmawa = roleMode === 'ditmawa';
  const meta = getKindMeta(kind, isAnonymousPending);

  const resolvedRoomName =
    roomName || entry?.room_name || pendingItem?.room_name || '—';
  const startIso = entry?.start_iso ?? pendingItem?.start_iso ?? '';
  const endIso = entry?.end_iso ?? pendingItem?.end_iso ?? '';
  const appId = entry?.application_id ?? pendingItem?.application_id ?? null;

  const canEditBlock =
    !isDitmawa && kind === 'BLOCK' && Boolean(entry && onEditBlock);
  const canEditExternal =
    !isDitmawa && kind === 'EXTERNAL' && Boolean(entry && onEditExternal);
  const canDelete =
    !isDitmawa &&
    (kind === 'BLOCK' || kind === 'EXTERNAL') &&
    Boolean(entry && onDeleteEntry);

  const items: KeyValueItem[] = [];

  if (isAnonymousPending && pendingItem) {
    items.push(
      { label: 'Ruangan', value: resolvedRoomName },
      ...(buildingName ? [{ label: 'Gedung', value: buildingName }] : []),
      {
        label: 'Jadwal (WIB)',
        value:
          startIso && endIso ? formatWibInterval(startIso, endIso) : '—',
      },
      {
        label: 'Jumlah Permintaan',
        value: `${pendingItem.pending_count} pengajuan tahap surat`,
      },
      { label: 'Sumber', value: meta.sourceLabel },
    );
  } else if (kind === 'PENDING' && pendingItem) {
    items.push(
      {
        label: 'Nomor Referensi',
        value: pendingItem.application_ref || '—',
        monospace: true,
      },
      { label: 'Kegiatan', value: pendingItem.event_name || '—' },
      { label: 'Ruangan', value: resolvedRoomName },
      ...(buildingName ? [{ label: 'Gedung', value: buildingName }] : []),
      {
        label: 'Jadwal (WIB)',
        value:
          startIso && endIso ? formatWibInterval(startIso, endIso) : '—',
      },
      { label: 'Sumber', value: meta.sourceLabel },
    );
  } else if (entry) {
    items.push(
      {
        label: 'Judul / Agenda',
        value:
          entry.title_internal ||
          entry.title_public ||
          (kind === 'BLOCK' ? 'Blokir Ruangan' : 'Agenda Terjadwal'),
        fullWidth: true,
      },
      { label: 'Ruangan', value: resolvedRoomName },
      ...(buildingName ? [{ label: 'Gedung', value: buildingName }] : []),
      {
        label: 'Jadwal (WIB)',
        value:
          startIso && endIso ? formatWibInterval(startIso, endIso) : '—',
      },
      { label: 'Sumber', value: meta.sourceLabel },
      {
        label: 'Status Entri',
        value:
          entry.status === 'CONFIRMED'
            ? 'Terkonfirmasi'
            : entry.status === 'ACTIVE_BLOCK'
              ? 'Blokir aktif'
              : 'Dibatalkan',
      },
    );

    if (entry.application_ref) {
      items.push({
        label: 'Nomor Referensi',
        value: entry.application_ref,
        monospace: true,
      });
    }
    if (entry.block_category) {
      items.push({
        label: 'Kategori Blokir',
        value:
          BLOCK_CATEGORY_LABELS[entry.block_category] ?? entry.block_category,
      });
    }
    if (entry.external_source_ref) {
      items.push({
        label: 'Referensi Eksternal',
        value: entry.external_source_ref,
        monospace: true,
      });
    }
    if (entry.external_category) {
      items.push({
        label: 'Kategori Eksternal',
        value: entry.external_category,
      });
    }
    if (entry.reason_public) {
      items.push({
        label: 'Keterangan Publik',
        value: entry.reason_public,
        fullWidth: true,
      });
    }
    if (entry.reason_internal) {
      items.push({
        label: 'Catatan Internal Petugas',
        value: entry.reason_internal,
        fullWidth: true,
      });
    }
    if (entry.created_by_label) {
      items.push({ label: 'Dicatat oleh', value: entry.created_by_label });
    }
    if (entry.updated_at) {
      items.push({
        label: 'Terakhir diperbarui',
        value: formatWibDateTime(entry.updated_at),
      });
    }
  }

  const headerIcon =
    kind === 'REQUEST' ? (
      <CalendarCheck className="h-5 w-5 text-[var(--success-fg)]" />
    ) : kind === 'EXTERNAL' ? (
      <Globe className="h-5 w-5 text-[var(--info-fg)]" />
    ) : kind === 'BLOCK' ? (
      <Ban className="h-5 w-5 text-[var(--danger-fg)]" />
    ) : (
      <Clock className="h-5 w-5 text-[var(--warning-fg)]" />
    );

  return (
    <>
      <OverlayHeader
        title={meta.title}
        description={resolvedRoomName}
        icon={headerIcon}
        onClose={close}
        closeDisabled={pending}
      />

      <OverlayBody className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <ToneBadge
            tone={meta.tone}
            icon={
              kind === 'REQUEST'
                ? 'CalendarCheck'
                : kind === 'BLOCK'
                  ? 'Ban'
                  : kind === 'EXTERNAL'
                    ? 'Info'
                    : 'Clock'
            }
            label={meta.badgeLabel}
          />
          {isDitmawa ? (
            <ToneBadge tone="neutral" icon="Info" label="Hanya baca" />
          ) : null}
        </div>

        {isAnonymousPending ? (
          <AlertBanner
            tone="info"
            title="Informasi identitas belum terbuka"
            description="Pengajuan ini masih berada pada tahap pemeriksaan surat Ditmawa dan belum diteruskan ke pengelola gedung. Detail pemohon dan dokumen akan terbuka secara otomatis setelah pemohon mengajukan ke gedung."
          />
        ) : null}

        {!isDitmawa && kind === 'REQUEST' ? (
          <AlertBanner
            tone="neutral"
            title="Booking terkonfirmasi tidak diubah langsung dari kalender"
            description="Untuk meninjau keputusan atau memproses pembatalan operasional, buka halaman detail pengajuan terkait."
          />
        ) : null}

        <div className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface)] p-4">
          <KeyValueList items={items} columns={2} />
        </div>
      </OverlayBody>

      <OverlayFooter className="sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          {canEditBlock && entry ? (
            <Button
              variant="secondary"
              size="md"
              leadingIcon={<Pencil className="h-4 w-4" />}
              onClick={() => onEditBlock?.(entry)}
            >
              Ubah Blokir
            </Button>
          ) : null}
          {canEditExternal && entry ? (
            <Button
              variant="secondary"
              size="md"
              leadingIcon={<Pencil className="h-4 w-4" />}
              onClick={() => onEditExternal?.(entry)}
            >
              Ubah Jadwal Eksternal
            </Button>
          ) : null}
          {canDelete && entry ? (
            <Button
              variant="danger"
              size="md"
              leadingIcon={<Trash2 className="h-4 w-4" />}
              onClick={() => onDeleteEntry?.(entry)}
            >
              {kind === 'BLOCK' ? 'Hapus Blokir' : 'Hapus Jadwal'}
            </Button>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isDitmawa && !isAnonymousPending && conflictHref ? (
            <Link
              href={conflictHref}
              onClick={close}
              className="btn btn-secondary min-h-[44px] px-4 py-2.5 text-[14px] no-underline"
            >
              <TriangleAlert className="h-4 w-4" aria-hidden="true" />
              <span>Kelola Konflik</span>
            </Link>
          ) : !isDitmawa &&
            !isAnonymousPending &&
            onOpenConflict &&
            (entry?.room_id || pendingItem?.room_id) &&
            startIso ? (
            <Button
              variant="secondary"
              leadingIcon={<TriangleAlert className="h-4 w-4" />}
              onClick={() => {
                const rid = entry?.room_id ?? pendingItem?.room_id ?? '';
                close();
                onOpenConflict(rid, startIso);
              }}
            >
              Kelola Konflik
            </Button>
          ) : null}

          {!isAnonymousPending && applicationHref ? (
            <Link
              href={applicationHref}
              onClick={close}
              className="btn btn-primary min-h-[44px] px-4 py-2.5 text-[14px] no-underline"
            >
              <span>Buka Detail Pengajuan</span>
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </Link>
          ) : !isAnonymousPending && appId && onOpenApplication ? (
            <Button
              variant="primary"
              trailingIcon={<ExternalLink className="h-4 w-4" />}
              onClick={() => {
                close();
                onOpenApplication(appId);
              }}
            >
              Buka Detail Pengajuan
            </Button>
          ) : null}

          <Button
            variant={
              !isAnonymousPending && (applicationHref || (appId && onOpenApplication))
                ? 'secondary'
                : 'primary'
            }
            onClick={close}
          >
            Tutup
          </Button>
        </div>
      </OverlayFooter>
    </>
  );
}
