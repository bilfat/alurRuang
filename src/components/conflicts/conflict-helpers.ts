// Shared presentation and formatting helpers for conflict & optimizer workspaces and modals.
// PRD Ref: L10, L11, F10, F11, M18, M32, M33; Design Ref: §9, §14.1

import type {
  ApprovalImpactKind,
  FacilityType,
  JobStatus,
  SolverStatus,
  StatusTone,
} from '@/types/domain';
import type { StatusIconName } from '@/lib/ui/status-map';

export function getApprovalImpactLabel(impact: ApprovalImpactKind): string {
  switch (impact) {
    case 'NONE':
      return 'Tidak ada perubahan material';
    case 'REVALIDATE_LETTER':
      return 'Perlu pemeriksaan ulang surat';
    case 'RESET_LETTER_AND_BOOKING':
      return 'Persetujuan surat & tahap booking direset untuk jadwal baru';
    case 'REROUTE_OWNER':
      return 'Pengajuan dialihkan ke pengelola unit tujuan';
  }
}

export function getApprovalImpactDescription(
  impact: ApprovalImpactKind,
  facilityType: FacilityType,
): string {
  switch (impact) {
    case 'NONE':
      return 'Ruangan dan jadwal tidak berubah secara material.';
    case 'REVALIDATE_LETTER':
      return 'Perubahan jadwal atau ruangan bersifat material; persetujuan surat akan ditinjau ulang sebelum diajukan ke gedung.';
    case 'RESET_LETTER_AND_BOOKING':
      return facilityType === 'PUBLIC'
        ? 'Jika pemohon menerima opsi ini, persetujuan surat aktif direset (riwayat tetap tersimpan) untuk pemeriksaan ulang Ditmawa sebelum diajukan kembali ke gedung.'
        : 'Jika pemohon menerima opsi ini, pengajuan kembali ke tahap pemeriksaan fakultas pada jadwal tujuan.';
    case 'REROUTE_OWNER':
      return 'Jika pemohon menerima opsi ini, pengajuan beralih ke pengelola unit tujuan dan memerlukan pemeriksaan ulang sesuai jalur unit tersebut.';
  }
}

export function getJobStatusPresentation(status: JobStatus): {
  tone: StatusTone;
  icon: StatusIconName;
  label: string;
} {
  switch (status) {
    case 'QUEUED':
      return { tone: 'neutral', icon: 'Clock', label: 'Dalam antrean' };
    case 'RUNNING':
      return { tone: 'info', icon: 'Clock', label: 'Sedang diproses' };
    case 'SUCCEEDED':
      return { tone: 'success', icon: 'Check', label: 'Selesai' };
    case 'NO_SOLUTION':
      return { tone: 'warning', icon: 'TriangleAlert', label: 'Tidak ada solusi' };
    case 'FAILED':
      return { tone: 'danger', icon: 'XCircle', label: 'Gagal diproses' };
    case 'STALE':
      return { tone: 'warning', icon: 'AlertCircle', label: 'Data berubah (perlu ulang)' };
  }
}

export function getSolverStatusPresentation(status: SolverStatus): {
  tone: StatusTone;
  icon: StatusIconName;
  label: string;
} {
  switch (status) {
    case 'OPTIMAL':
      return { tone: 'info', icon: 'Check', label: 'Optimal (batas pencarian tuntas)' };
    case 'FEASIBLE':
      return { tone: 'info', icon: 'Info', label: 'Layak (parsial/berbatas simpul)' };
    case 'INFEASIBLE':
      return { tone: 'warning', icon: 'TriangleAlert', label: 'Tidak layak secara batasan' };
    case 'UNKNOWN':
      return { tone: 'neutral', icon: 'HelpCircle', label: 'Status solver tidak pasti' };
  }
}

export function formatElapsedSeconds(
  createdAtIso: string,
  completedAtIso: string | null | undefined,
  nowMs: number,
): string {
  const startMs = Date.parse(createdAtIso);
  if (!Number.isFinite(startMs)) return '—';
  const endMs = completedAtIso ? Date.parse(completedAtIso) : nowMs;
  if (!Number.isFinite(endMs)) return '—';
  const diffSec = Math.max(0, (endMs - startMs) / 1000);
  return `${diffSec.toFixed(1)} dtk`;
}

export const OFFER_EXPIRY_PRESETS = [
  { value: '12', label: '12 jam dari sekarang' },
  { value: '24', label: '24 jam dari sekarang (Default)' },
  { value: '48', label: '48 jam dari sekarang' },
  { value: '72', label: '72 jam dari sekarang' },
  { value: 'custom', label: 'Atur tanggal & jam WIB sendiri' },
] as const;
