'use client';

// Facility card for Beranda featured grid & Katalog Fasilitas (zero nested anchors).
// PRD Ref: P01, P02, M02; Design Ref: §4.1, §8.2, §10

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Building2,
  Eye,
  MapPin,
  Users,
} from 'lucide-react';
import type { PublicFacilityItem } from '@/lib/api';
import { formatCapacity } from '@/lib/ui/date-time';
import { useOverlay } from '@/components/overlays/OverlayContext';
import { Button, Skeleton, ToneBadge } from '@/components/ui';
import { GeometricFacilityPlaceholder } from './GeometricFacilityPlaceholder';

export interface FacilityCardSlotStatus {
  state: 'LOADING' | 'AVAILABLE' | 'PENDING' | 'CONFIRMED' | 'BLOCKED' | 'CLOSED' | 'PAST';
  pendingCount?: number;
  label?: string;
  startIso?: string;
  endIso?: string;
  date?: string;
  startTime?: string;
  endTime?: string;
}

export interface FacilityCardProps {
  facility: PublicFacilityItem;
  slotStatus?: FacilityCardSlotStatus;
  headingAs?: 'h2' | 'h3';
  className?: string;
}

export function FacilityCard({
  facility,
  slotStatus,
  headingAs = 'h2',
  className = '',
}: FacilityCardProps) {
  const HeadingTag = headingAs;
  const router = useRouter();
  const { openOverlay } = useOverlay();

  const isPublic = facility.facility_type === 'PUBLIC';
  const visibleAmenities = facility.amenities.slice(0, 3);
  const extraAmenitiesCount = Math.max(0, facility.amenities.length - 3);

  const buildApplyUrl = () => {
    const params = new URLSearchParams();
    params.set('room', facility.id);
    if (
      slotStatus?.date &&
      slotStatus?.startTime &&
      slotStatus?.endTime &&
      slotStatus.startTime < slotStatus.endTime
    ) {
      params.set('date', slotStatus.date);
      params.set('start', slotStatus.startTime);
      params.set('end', slotStatus.endTime);
    }
    return `/pengajuan/baru?${params.toString()}`;
  };

  const handleApplyClick = () => {
    const applyHref = buildApplyUrl();

    if (slotStatus?.state === 'PENDING' && slotStatus.startIso && slotStatus.endIso) {
      openOverlay('conflict-warning', {
        variant: 'POTENTIAL',
        roomName: facility.name,
        buildingName: facility.building.name,
        startIso: slotStatus.startIso,
        endIso: slotStatus.endIso,
        pendingCount: slotStatus.pendingCount ?? 1,
        onProceed: () => {
          router.push(applyHref);
        },
        onChooseOther: () => {},
      });
      return;
    }

    if (
      (slotStatus?.state === 'CONFIRMED' ||
        slotStatus?.state === 'BLOCKED' ||
        slotStatus?.state === 'CLOSED' ||
        slotStatus?.state === 'PAST') &&
      slotStatus.startIso &&
      slotStatus.endIso
    ) {
      openOverlay('conflict-warning', {
        variant: 'SLOT_UNAVAILABLE',
        roomName: facility.name,
        buildingName: facility.building.name,
        startIso: slotStatus.startIso,
        endIso: slotStatus.endIso,
        explanation:
          slotStatus.state === 'CLOSED'
            ? 'Jadwal yang Anda filter berada di luar jam operasional ruangan ini. Silakan lihat kalender untuk memilih jam operasional yang terbuka.'
            : slotStatus.state === 'PAST'
              ? 'Waktu yang dipilih sudah berlalu menurut waktu WIB. Pilih tanggal dan jam mendatang.'
              : 'Slot ini sudah terisi jadwal tetap atau diblokir operasional. Buka kalender atau detail ruangan untuk memilih waktu lain.',
        onViewAlternatives: () => {
          router.push(
            `/kalender?room=${encodeURIComponent(facility.id)}&building=${encodeURIComponent(facility.building_id)}${slotStatus.date ? `&date=${encodeURIComponent(slotStatus.date)}` : ''}`,
          );
        },
        onChooseOther: () => {
          router.push(`/fasilitas/${facility.slug}`);
        },
      });
      return;
    }

    router.push(applyHref);
  };

  const handleQuickView = () => {
    openOverlay('facility-quick-view', {
      slug: facility.slug,
      initialDate: slotStatus?.date,
      initialStartTime: slotStatus?.startTime,
      initialEndTime: slotStatus?.endTime,
    });
  };

  const renderSlotBadge = () => {
    if (!slotStatus) return null;
    if (slotStatus.state === 'LOADING') {
      return <Skeleton className="h-6 w-28 rounded-full" />;
    }
    if (slotStatus.state === 'AVAILABLE') {
      return (
        <ToneBadge
          tone="success"
          icon="Check"
          label="Tersedia pada slot"
        />
      );
    }
    if (slotStatus.state === 'PENDING') {
      return (
        <ToneBadge
          tone="warning"
          icon="TriangleAlert"
          label={`Ada permintaan pending (${slotStatus.pendingCount ?? 1})`}
        />
      );
    }
    if (slotStatus.state === 'CONFIRMED') {
      return (
        <ToneBadge
          tone="danger"
          icon="CalendarX2"
          label="Sudah dikonfirmasi"
        />
      );
    }
    if (slotStatus.state === 'BLOCKED') {
      return (
        <ToneBadge
          tone="unavailable"
          icon="Ban"
          label={slotStatus.label || 'Tidak tersedia'}
        />
      );
    }
    if (slotStatus.state === 'CLOSED') {
      return <ToneBadge tone="neutral" icon="Ban" label="Di luar jam buka" />;
    }
    return <ToneBadge tone="neutral" icon="Clock" label="Waktu berlalu" />;
  };

  return (
    <article
      className={[
        'facility-card flex min-w-0 flex-col overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface)] transition-[border-color,box-shadow] duration-150 hover:border-[var(--border-control)] hover:shadow-[var(--shadow-1)]',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {/* Visual header (non-anchor so zero nested interactive elements) */}
      <div className="relative aspect-[16/9] w-full overflow-hidden border-b border-[var(--border-subtle)] bg-[var(--slate-100)]">
        {facility.photo_url ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={facility.photo_url}
            alt={facility.photo_alt || facility.name}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover"
          />
        ) : (
          <GeometricFacilityPlaceholder
            name={facility.name}
            facilityType={facility.facility_type}
            buildingCode={facility.building.code}
            className="h-full w-full"
          />
        )}
        <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
          <ToneBadge
            tone={isPublic ? 'info' : 'offer'}
            icon={isPublic ? 'Info' : 'Check'}
            label={isPublic ? 'Fasilitas Umum' : 'Fasilitas Fakultas'}
            className="shadow-[var(--shadow-1)]"
          />
        </div>
      </div>

      {/* Card content */}
      <div className="flex flex-1 flex-col gap-3 p-4 md:p-5">
        <div className="space-y-1">
          <HeadingTag className="heading-4 text-[var(--text-primary)]">
            <Link
              href={`/fasilitas/${facility.slug}`}
              className="text-[var(--text-primary)] no-underline hover:text-[var(--primary)] hover:underline"
            >
              {facility.name}
            </Link>
          </HeadingTag>
          <p className="flex items-center gap-1.5 text-[13px] text-[var(--text-secondary)]">
            <Building2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{facility.building.name}</span>
          </p>
        </div>

        {/* Capacity & location */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px] text-[var(--text-secondary)]">
          <span className="tabular inline-flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
            <Users className="h-3.5 w-3.5 text-[var(--primary)]" aria-hidden="true" />
            <span>{formatCapacity(facility.capacity)}</span>
          </span>
          {facility.floor ? (
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{facility.floor}</span>
            </span>
          ) : null}
        </div>

        {/* Optional slot status */}
        {slotStatus ? <div>{renderSlotBadge()}</div> : null}

        {/* Amenities */}
        {visibleAmenities.length > 0 ? (
          <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
            {visibleAmenities.map((item) => (
              <li
                key={item}
                className="rounded-full border border-[var(--border-subtle)] bg-[var(--slate-50)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--text-secondary)]"
              >
                {item}
              </li>
            ))}
            {extraAmenitiesCount > 0 ? (
              <li className="tabular rounded-full bg-[var(--slate-100)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--text-secondary)]">
                +{extraAmenitiesCount} lainnya
              </li>
            ) : null}
          </ul>
        ) : null}

        <p className="mt-auto pt-1 text-[12px] leading-[18px] text-[var(--text-secondary)]">
          {isPublic
            ? 'Alur 2 tahap: pengesahan DKKA/Ditmawa lalu konfirmasi ASUS'
            : `Alur 1 tahap: konfirmasi langsung ${facility.owner_unit_name || 'fakultas'}`}
        </p>

        {/* Independent action buttons */}
        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-3">
          <Button
            variant="secondary"
            size="sm"
            leadingIcon={<Eye className="h-4 w-4" />}
            onClick={handleQuickView}
            className="flex-1"
          >
            Pratinjau Cepat
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={slotStatus?.state === 'LOADING'}
            trailingIcon={<ArrowRight className="h-4 w-4" />}
            onClick={handleApplyClick}
            className="flex-1"
          >
            Ajukan
          </Button>
        </div>
      </div>
    </article>
  );
}
