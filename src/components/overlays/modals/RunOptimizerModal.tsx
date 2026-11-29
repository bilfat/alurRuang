'use client';

// PRD Ref: M32, L11, F11, B08; Design Ref: §13, §14.1
// Optimizer configuration & launch modal: displays active scope, selected actionable requests,
// fixed obstacles count, candidate rooms multi-select within scope, deterministic solver policy,
// explicit no-auto-approve/no-auto-book disclosure, and launches async optimization job.

import * as React from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { api, isApiError } from '@/lib/api';
import { formatCapacity, formatWibInterval } from '@/lib/ui/date-time';
import {
  AlertBanner,
  Button,
  Checkbox,
  Switch,
  ToneBadge,
} from '@/components/ui';
import {
  OverlayBody,
  OverlayFooter,
  OverlayHeader,
} from '../OverlayHost';
import type {
  OverlayInjectedProps,
  RunOptimizerModalProps,
} from '../registry';

export function RunOptimizerModal({
  conflictGroupId,
  roomName,
  buildingName,
  windowStartIso,
  windowEndIso,
  scopeLabel,
  selectedRequests,
  preSubmitAggregateCount = 0,
  fixedOccupancyCount,
  candidateRooms,
  defaultCandidateRoomIds,
  onJobCreated,
  close,
  setPending,
  pending,
}: RunOptimizerModalProps & OverlayInjectedProps) {
  const submittingRef = React.useRef(false);

  const [selectedRoomIds, setSelectedRoomIds] = React.useState<string[]>(() => {
    if (defaultCandidateRoomIds && defaultCandidateRoomIds.length > 0) {
      return defaultCandidateRoomIds;
    }
    return candidateRooms.map((r) => r.id);
  });
  const [priorityPolicy, setPriorityPolicy] = React.useState(false);
  const [roomError, setRoomError] = React.useState<string | null>(null);
  const [submitError, setSubmitError] = React.useState<string | null>(null);

  const toggleRoom = (roomId: string, checked: boolean) => {
    setSelectedRoomIds((prev) => {
      if (checked) {
        return prev.includes(roomId) ? prev : [...prev, roomId];
      }
      return prev.filter((id) => id !== roomId);
    });
    if (roomError) setRoomError(null);
  };

  const handleSelectAllRooms = () => {
    setSelectedRoomIds(candidateRooms.map((r) => r.id));
    if (roomError) setRoomError(null);
  };

  const handleClearRooms = () => {
    setSelectedRoomIds([]);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submittingRef.current || pending) return;

    if (selectedRequests.length === 0) {
      setSubmitError(
        'Pilih minimal satu pengajuan yang dapat ditindak sebelum menjalankan optimasi.',
      );
      return;
    }

    if (selectedRoomIds.length === 0) {
      setRoomError(
        'Pilih minimal satu ruangan kandidat dalam cakupan kewenangan Anda.',
      );
      return;
    }

    submittingRef.current = true;
    setRoomError(null);
    setSubmitError(null);
    setPending(true);

    try {
      const job = await api.admin.createOptimizationJob({
        conflict_group_id: conflictGroupId,
        request_ids: selectedRequests.map((r) => r.id),
        candidate_room_ids: selectedRoomIds,
        priority_policy: priorityPolicy,
      });

      submittingRef.current = false;
      setPending(false);
      onJobCreated(job);
      close();
    } catch (err: unknown) {
      submittingRef.current = false;
      setPending(false);
      setSubmitError(
        isApiError(err) || err instanceof Error
          ? err.message
          : 'Gagal memulai proses optimasi jadwal. Silakan coba kembali.',
      );
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="flex min-h-0 flex-1 flex-col"
    >
      <OverlayHeader
        title="Konfigurasi & jalankan optimasi jadwal"
        description={`${roomName} · ${buildingName} · ${formatWibInterval(windowStartIso, windowEndIso)}`}
        icon={
          <SlidersHorizontal
            className="h-5 w-5 text-[var(--primary)]"
            aria-hidden="true"
          />
        }
        onClose={close}
        closeDisabled={pending}
      />

      <OverlayBody className="space-y-5">
        <AlertBanner
          tone="info"
          title="Optimasi hanya menyusun rancangan penawaran alternatif"
          description="Optimasi tidak mengonfirmasi booking atau menyetujui surat secara otomatis. Jadwal tetap (terkonfirmasi, blokir, dan jadwal eksternal) tidak akan dipindahkan."
        />

        {/* Scope & input summary */}
        <div className="grid grid-cols-1 gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-3.5 sm:grid-cols-3">
          <div className="min-w-0">
            <p className="text-[12px] font-medium text-[var(--text-secondary)]">
              Cakupan aktif
            </p>
            <p className="mt-0.5 text-[14px] font-semibold text-[var(--text-primary)]">
              {scopeLabel}
            </p>
          </div>
          <div className="min-w-0">
            <p className="text-[12px] font-medium text-[var(--text-secondary)]">
              Permintaan dipilih
            </p>
            <p className="tabular mt-0.5 text-[14px] font-semibold text-[var(--text-primary)]">
              {selectedRequests.length} pengajuan
            </p>
          </div>
          <div className="min-w-0">
            <p className="text-[12px] font-medium text-[var(--text-secondary)]">
              Slot terkunci (tetap)
            </p>
            <p className="tabular mt-0.5 text-[14px] font-semibold text-[var(--text-primary)]">
              {fixedOccupancyCount} jadwal tetap
            </p>
          </div>
        </div>

        {preSubmitAggregateCount > 0 ? (
          <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface)] p-3 text-[13px] leading-[20px] text-[var(--text-secondary)]">
            <span className="tabular font-semibold text-[var(--text-primary)]">
              {preSubmitAggregateCount} permintaan pra-submit tahap gedung
            </span>{' '}
            pada slot ini tercatat sebagai agregat anonim dan tidak disertakan
            dalam pemilihan optimasi maupun penawaran personal.
          </div>
        ) : null}

        {/* Selected requests preview */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[14px] font-semibold text-[var(--text-primary)]">
              Daftar permintaan yang dioptimasi
            </p>
            <ToneBadge
              tone="neutral"
              icon="Info"
              label={`${selectedRequests.length} dipilih`}
            />
          </div>
          <div className="max-h-[140px] divide-y divide-[var(--border-subtle)] overflow-y-auto rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface)]">
            {selectedRequests.map((req) => (
              <div
                key={req.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[13px]"
              >
                <div className="min-w-0 flex-1">
                  <span className="mono-ref font-semibold text-[var(--text-primary)]">
                    {req.reference}
                  </span>
                  <span className="mx-1.5 text-[var(--text-muted)]">·</span>
                  <span className="text-[var(--text-primary)]">
                    {req.eventName}
                  </span>
                </div>
                <span className="tabular shrink-0 text-[12px] text-[var(--text-secondary)]">
                  {formatCapacity(req.participantCount)}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Candidate rooms multi-select */}
        <fieldset className="space-y-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <legend className="px-1 text-[14px] font-semibold text-[var(--text-primary)]">
              Ruangan kandidat dalam cakupan
              <span className="ml-1 text-[var(--danger-fg)]" aria-hidden="true">
                *
              </span>
            </legend>
            <div className="flex items-center gap-2">
              <Button
                variant="link"
                size="sm"
                disabled={pending}
                onClick={handleSelectAllRooms}
              >
                Pilih semua
              </Button>
              <Button
                variant="link"
                size="sm"
                disabled={pending}
                onClick={handleClearRooms}
              >
                Kosongkan
              </Button>
            </div>
          </div>

          {candidateRooms.length === 0 ? (
            <p className="text-[13px] text-[var(--text-secondary)]">
              Tidak ada ruangan aktif yang dapat dipinjam dalam cakupan Anda.
            </p>
          ) : (
            <div className="max-h-[180px] divide-y divide-[var(--border-subtle)] overflow-y-auto">
              {candidateRooms.map((room) => (
                <Checkbox
                  key={room.id}
                  label={`${room.code} · ${room.name}`}
                  description={`${room.buildingName} · Kapasitas ${formatCapacity(room.capacity)}`}
                  checked={selectedRoomIds.includes(room.id)}
                  onCheckedChange={(val) => toggleRoom(room.id, val === true)}
                  disabled={pending}
                />
              ))}
            </div>
          )}

          {roomError ? (
            <p
              role="alert"
              className="mt-1 text-[13px] font-medium text-[var(--danger-fg)]"
            >
              {roomError}
            </p>
          ) : null}
        </fieldset>

        {/* Solver policy & priority toggle */}
        <div className="space-y-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-3.5">
          <div className="space-y-1">
            <p className="text-[13px] font-semibold text-[var(--text-primary)]">
              Kebijakan pencarian & batas waktu solver
            </p>
            <p className="text-[13px] leading-[20px] text-[var(--text-secondary)]">
              Solver deterministik mengevaluasi grid 30 menit WIB dengan batas
              simpul terukur. Objektif: memaksimalkan kegiatan yang memenuhi
              batasan kapasitas, fasilitas wajib, jam buka, dan jeda antar
              kegiatan, lalu meminimalkan pindah ruang dan geser waktu.
            </p>
          </div>
          <Switch
            label="Terapkan bobot prioritas kategori pemohon"
            description="Jika aktif, penentuan alokasi memprioritaskan Unit Internal, lalu Ormawa, UKM, dan Mahasiswa ketika jumlah kegiatan teralokasi sama."
            checked={priorityPolicy}
            onCheckedChange={setPriorityPolicy}
            disabled={pending}
          />
        </div>

        {submitError ? (
          <AlertBanner
            tone="danger"
            title="Proses optimasi belum dapat dimulai"
            description={submitError}
          />
        ) : null}
      </OverlayBody>

      <OverlayFooter>
        <Button variant="secondary" onClick={close} disabled={pending}>
          Batal
        </Button>
        <Button
          type="submit"
          variant="primary"
          pending={pending}
          pendingLabel="Menyiapkan optimasi…"
        >
          Jalankan Optimasi
        </Button>
      </OverlayFooter>
    </form>
  );
}
