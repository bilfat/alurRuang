// Exhaustive status visual language and applicant priority resolver.
// PRD Ref: §4.1, §4.3; Design Ref: §2.2, §9, §9.1

import type {
  Application,
  BookingStatus,
  CancellationStatus,
  ConflictState,
  LetterStatus,
  OfferStatus,
  RequestLifecycle,
  StatusTone,
} from '@/types/domain';
import { isPastEndTime } from './date-time';

export type StatusKind =
  | 'letter'
  | 'booking'
  | 'conflict'
  | 'cancellation'
  | 'lifecycle'
  | 'offer';

export type StatusIconName =
  | 'Clock'
  | 'FilePenLine'
  | 'FileCheck'
  | 'XCircle'
  | 'Circle'
  | 'CalendarCheck'
  | 'Ban'
  | 'Check'
  | 'TriangleAlert'
  | 'CalendarX2'
  | 'Info'
  | 'Archive'
  | 'CalendarPlus'
  | 'X'
  | 'AlertCircle'
  | 'HelpCircle';

export interface StatusPresentation {
  tone: StatusTone;
  icon: StatusIconName;
  label: string;
  isUnknown?: boolean;
}

const UNKNOWN_PRESENTATION: StatusPresentation = {
  tone: 'neutral',
  icon: 'HelpCircle',
  label: 'Status belum diketahui',
  isUnknown: true,
};

const LETTER_STATUS_MAP: Record<LetterStatus, StatusPresentation> = {
  PENDING_REVIEW: {
    tone: 'warning',
    icon: 'Clock',
    label: 'Surat sedang diperiksa',
  },
  REVISION_REQUIRED: {
    tone: 'revision',
    icon: 'FilePenLine',
    label: 'Surat perlu revisi',
  },
  APPROVED: {
    // Strictly Info Blue — ACC is NEVER Success Green.
    tone: 'info',
    icon: 'FileCheck',
    label: 'Surat disetujui',
  },
  REJECTED: {
    tone: 'danger',
    icon: 'XCircle',
    label: 'Surat ditolak',
  },
};

const BOOKING_STATUS_MAP: Record<BookingStatus, StatusPresentation> = {
  NOT_SUBMITTED: {
    tone: 'neutral',
    icon: 'Circle',
    label: 'Belum diajukan ke gedung',
  },
  PENDING: {
    tone: 'warning',
    icon: 'Clock',
    label: 'Menunggu konfirmasi peminjaman',
  },
  REVISION_REQUIRED: {
    tone: 'revision',
    icon: 'FilePenLine',
    label: 'Peminjaman perlu revisi',
  },
  CONFIRMED: {
    // Strictly Success Green — reserved for confirmed booking only.
    tone: 'success',
    icon: 'CalendarCheck',
    label: 'Booking terkonfirmasi',
  },
  REJECTED: {
    tone: 'danger',
    icon: 'XCircle',
    label: 'Peminjaman ditolak',
  },
  CANCELLED: {
    tone: 'neutral',
    icon: 'Ban',
    label: 'Booking dibatalkan',
  },
};

const CONFLICT_STATE_MAP: Record<ConflictState, StatusPresentation> = {
  NONE: {
    tone: 'neutral',
    icon: 'Check',
    label: 'Tidak ada konflik',
  },
  POTENTIAL: {
    tone: 'warning',
    icon: 'TriangleAlert',
    label: 'Ada permintaan bersaing',
  },
  SLOT_UNAVAILABLE: {
    tone: 'danger',
    icon: 'CalendarX2',
    label: 'Slot asal tidak tersedia',
  },
};

const CANCELLATION_STATUS_MAP: Record<CancellationStatus, StatusPresentation> = {
  NONE: {
    tone: 'neutral',
    icon: 'Circle',
    label: 'Tidak ada permintaan',
  },
  REQUESTED: {
    tone: 'warning',
    icon: 'Clock',
    label: 'Pembatalan menunggu keputusan',
  },
  APPROVED: {
    tone: 'neutral',
    icon: 'Ban',
    label: 'Pembatalan disetujui',
  },
  DENIED: {
    tone: 'info',
    icon: 'Info',
    label: 'Pembatalan ditolak',
  },
};

const LIFECYCLE_MAP: Record<RequestLifecycle, StatusPresentation> = {
  ACTIVE: {
    tone: 'neutral',
    icon: 'Circle',
    label: 'Aktif',
  },
  CLOSED: {
    tone: 'neutral',
    icon: 'Archive',
    label: 'Ditutup',
  },
};

const OFFER_STATUS_MAP: Record<OfferStatus, StatusPresentation> = {
  OPEN: {
    tone: 'offer',
    icon: 'CalendarPlus',
    label: 'Alternatif tersedia',
  },
  ACCEPTED: {
    tone: 'info',
    icon: 'Check',
    label: 'Alternatif dipilih',
  },
  DECLINED: {
    tone: 'neutral',
    icon: 'X',
    label: 'Tawaran ditolak',
  },
  EXPIRED: {
    tone: 'neutral',
    icon: 'Clock',
    label: 'Tawaran kedaluwarsa',
  },
  INVALIDATED: {
    tone: 'neutral',
    icon: 'AlertCircle',
    label: 'Tawaran tidak berlaku',
  },
};

const STATUS_REGISTRY: Record<
  StatusKind,
  Record<string, StatusPresentation>
> = {
  letter: LETTER_STATUS_MAP,
  booking: BOOKING_STATUS_MAP,
  conflict: CONFLICT_STATE_MAP,
  cancellation: CANCELLATION_STATUS_MAP,
  lifecycle: LIFECYCLE_MAP,
  offer: OFFER_STATUS_MAP,
};

export function getStatusPresentation(
  kind: StatusKind,
  value: string | null | undefined,
): StatusPresentation {
  if (!value) return UNKNOWN_PRESENTATION;
  const table = STATUS_REGISTRY[kind];
  if (!table) return UNKNOWN_PRESENTATION;
  return table[value] ?? UNKNOWN_PRESENTATION;
}

export type PrimaryApplicantStatusCode =
  | 'CLOSED_CANCELLED'
  | 'CLOSED_REJECTED'
  | 'CLOSED_OTHER'
  | 'CANCELLATION_REQUESTED'
  | 'BOOKING_ENDED'
  | 'BOOKING_CONFIRMED'
  | 'REVISION_REQUIRED'
  | 'SLOT_UNAVAILABLE'
  | 'LETTER_PENDING_REVIEW'
  | 'LETTER_APPROVED_AWAITING_BUILDING_SUBMIT'
  | 'BOOKING_PENDING'
  | 'UNKNOWN';

export interface PrimaryApplicantStatus extends StatusPresentation {
  code: PrimaryApplicantStatusCode;
  nextStepHint: string;
}

/**
 * Resolves the single primary summary status for applicant cards following PRD §4.3 exact order:
 * 1. CLOSED (cancelled / rejected)
 * 2. cancellation REQUESTED
 * 3. booking CONFIRMED (or derived past-time)
 * 4. letter or booking REVISION_REQUIRED
 * 5. conflict SLOT_UNAVAILABLE
 * 6. letter PENDING_REVIEW
 * 7. public letter APPROVED + booking NOT_SUBMITTED
 * 8. booking PENDING
 * 9. unknown fallback
 */
export function resolvePrimaryApplicantStatus(
  app: Pick<
    Application,
    | 'request_lifecycle'
    | 'cancellation_status'
    | 'booking_status'
    | 'letter_status'
    | 'conflict_state'
    | 'end_iso'
  >,
  nowIso?: string,
): PrimaryApplicantStatus {
  // 1. CLOSED
  if (app.request_lifecycle === 'CLOSED') {
    if (app.booking_status === 'CANCELLED') {
      return {
        code: 'CLOSED_CANCELLED',
        tone: 'neutral',
        icon: 'Ban',
        label: 'Booking dibatalkan',
        nextStepHint:
          'Pengajuan telah dibatalkan. Anda dapat mengajukan peminjaman baru jika diperlukan.',
      };
    }
    if (app.letter_status === 'REJECTED') {
      return {
        code: 'CLOSED_REJECTED',
        tone: 'danger',
        icon: 'XCircle',
        label: 'Surat ditolak',
        nextStepHint:
          'Periksa alasan penolakan dari petugas. Buat pengajuan baru bila ingin menjadwalkan ulang.',
      };
    }
    if (app.booking_status === 'REJECTED') {
      return {
        code: 'CLOSED_REJECTED',
        tone: 'danger',
        icon: 'XCircle',
        label: 'Peminjaman ditolak',
        nextStepHint:
          'Periksa alasan penolakan pengelola fasilitas sebelum mengajukan jadwal lain.',
      };
    }
    return {
      code: 'CLOSED_OTHER',
      tone: 'neutral',
      icon: 'Archive',
      label: 'Pengajuan ditutup',
      nextStepHint: 'Pengajuan ini sudah tidak aktif.',
    };
  }

  // 2. cancellation REQUESTED
  if (app.cancellation_status === 'REQUESTED') {
    return {
      code: 'CANCELLATION_REQUESTED',
      tone: 'warning',
      icon: 'Clock',
      label: 'Pembatalan menunggu keputusan',
      nextStepHint:
        'Booking masih berstatus terkonfirmasi dan slot tetap terkunci sampai pengelola memutuskan pembatalan.',
    };
  }

  // 3. booking CONFIRMED (or derived past end time)
  if (app.booking_status === 'CONFIRMED') {
    if (isPastEndTime(app.end_iso, nowIso)) {
      return {
        code: 'BOOKING_ENDED',
        tone: 'neutral',
        icon: 'Archive',
        label: 'Waktu peminjaman berakhir',
        nextStepHint:
          'Jadwal peminjaman telah selesai menurut waktu WIB. Riwayat dan ringkasan tetap tersimpan.',
      };
    }
    return {
      code: 'BOOKING_CONFIRMED',
      tone: 'success',
      icon: 'CalendarCheck',
      label: 'Booking terkonfirmasi',
      nextStepHint:
        'Jadwal ruangan telah resmi terpesan. Anda dapat membuka bukti ringkasan peminjaman.',
    };
  }

  // 4. REVISION_REQUIRED (letter or booking)
  if (app.letter_status === 'REVISION_REQUIRED') {
    return {
      code: 'REVISION_REQUIRED',
      tone: 'revision',
      icon: 'FilePenLine',
      label: 'Surat perlu revisi',
      nextStepHint:
        'Perbaiki data atau dokumen yang diminta pemeriksa lalu kirim ulang pengajuan.',
    };
  }
  if (app.booking_status === 'REVISION_REQUIRED') {
    return {
      code: 'REVISION_REQUIRED',
      tone: 'revision',
      icon: 'FilePenLine',
      label: 'Peminjaman perlu revisi',
      nextStepHint:
        'Perbaiki persyaratan operasional yang diminta pengelola fasilitas lalu kirim ulang.',
    };
  }

  // 5. conflict SLOT_UNAVAILABLE
  if (app.conflict_state === 'SLOT_UNAVAILABLE') {
    return {
      code: 'SLOT_UNAVAILABLE',
      tone: 'danger',
      icon: 'CalendarX2',
      label: 'Slot asal tidak tersedia',
      nextStepHint:
        'Jadwal yang diminta sudah terisi. Lihat alternatif ruangan atau waktu yang tersedia.',
    };
  }

  // 6. letter PENDING_REVIEW
  if (app.letter_status === 'PENDING_REVIEW') {
    return {
      code: 'LETTER_PENDING_REVIEW',
      tone: 'warning',
      icon: 'Clock',
      label: 'Surat sedang diperiksa',
      nextStepHint:
        'Menunggu hasil pemeriksaan surat (DKKA/Ditmawa atau Fakultas). Alokasi ruangan belum dikonfirmasi oleh ASUS.',
    };
  }

  // 7. public letter APPROVED + booking NOT_SUBMITTED
  if (
    app.letter_status === 'APPROVED' &&
    app.booking_status === 'NOT_SUBMITTED'
  ) {
    return {
      code: 'LETTER_APPROVED_AWAITING_BUILDING_SUBMIT',
      tone: 'info',
      icon: 'FileCheck',
      label: 'Surat disahkan DKKA — belum diajukan ke ASUS',
      nextStepHint:
        'Surat telah disahkan. Alokasi ruangan belum dikonfirmasi oleh ASUS. Lanjutkan pengajuan ke pengelola gedung.',
    };
  }

  // 8. booking PENDING
  if (app.booking_status === 'PENDING') {
    return {
      code: 'BOOKING_PENDING',
      tone: 'warning',
      icon: 'Clock',
      label: 'Menunggu konfirmasi ASUS/LOGAS',
      nextStepHint:
        'Pengajuan telah masuk ke pengelola fasilitas (ASUS/LOGAS) dan menunggu konfirmasi alokasi ruangan.',
    };
  }

  // 9. Fallback unknown
  return {
    code: 'UNKNOWN',
    ...UNKNOWN_PRESENTATION,
    nextStepHint:
      'Muat ulang halaman untuk memastikan status terbaru dari sistem.',
  };
}
