'use client';

// PRD Ref: M35, S04; Design Ref: §8.1, §12.6, §13
// Admin assignment editor: readonly role, compatible unit/building multi-select,
// LOGAS-only public building creation toggle, session-invalidation notice,
// and last-responsible-admin conflict protection.

import * as React from 'react';
import { ShieldCheck } from 'lucide-react';
import { api, isApiError } from '@/lib/api';
import { getRoleLabel } from '@/lib/ui/permissions';
import {
  AlertBanner,
  Button,
  Checkbox,
  RoleBadge,
  Switch,
  ToneBadge,
} from '@/components/ui';
import { useToast } from '../ToastContext';
import {
  OverlayBody,
  OverlayFooter,
  OverlayHeader,
} from '../OverlayHost';
import type {
  AssignmentModalProps,
  OverlayInjectedProps,
} from '../registry';
import type { Building, Unit } from '@/types/domain';

export function AssignmentModal({
  account,
  units: initialUnits,
  buildings: initialBuildings,
  initialBuildingId,
  onSaved,
  close,
  replace,
  setPending,
  pending,
}: AssignmentModalProps & OverlayInjectedProps) {
  const { toast } = useToast();

  const [units, setUnits] = React.useState<Unit[]>(initialUnits ?? []);
  const [buildings, setBuildings] = React.useState<Building[]>(
    initialBuildings ?? [],
  );
  const [loadingRefs, setLoadingRefs] = React.useState(
    !initialUnits || !initialBuildings,
  );

  const [unitIds, setUnitIds] = React.useState<string[]>(
    account.assignment.unit_ids,
  );
  const [buildingIds, setBuildingIds] = React.useState<string[]>(() => {
    const base = [...account.assignment.building_ids];
    if (initialBuildingId && !base.includes(initialBuildingId)) {
      base.push(initialBuildingId);
    }
    return base;
  });
  const [canCreatePublicBuildings, setCanCreatePublicBuildings] =
    React.useState(account.assignment.can_create_public_buildings);

  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const submittingRef = React.useRef(false);

  React.useEffect(() => {
    let cancelled = false;
    if (initialUnits && initialBuildings) {
      setLoadingRefs(false);
      return;
    }
    const loadRefs = async () => {
      try {
        const [unitRes, dirRes] = await Promise.all([
          api.super.listUnits(),
          api.super.listGlobalDirectory(),
        ]);
        if (cancelled) return;
        setUnits(unitRes.items);
        setBuildings(dirRes.buildings);
      } catch {
        // Ignore; error shown on save if invalid
      } finally {
        if (!cancelled) setLoadingRefs(false);
      }
    };
    void loadRefs();
    return () => {
      cancelled = true;
    };
  }, [initialUnits, initialBuildings]);

  const toggleUnit = (id: string, checked: boolean) => {
    const nextUnits = checked
      ? Array.from(new Set([...unitIds, id]))
      : unitIds.filter((x) => x !== id);
    setUnitIds(nextUnits);
    if (account.role === 'FACULTY') {
      setBuildingIds((prev) =>
        prev.filter((bid) =>
          buildings.some(
            (b) => b.id === bid && nextUnits.includes(b.owner_unit_id),
          ),
        ),
      );
    }
  };

  const toggleBuilding = (id: string, checked: boolean) => {
    setBuildingIds((prev) =>
      checked ? Array.from(new Set([...prev, id])) : prev.filter((x) => x !== id),
    );
  };

  const removedAssignedUnits = React.useMemo(
    () =>
      account.assignment.unit_ids.filter((prevId) => !unitIds.includes(prevId)),
    [account.assignment.unit_ids, unitIds],
  );

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submittingRef.current || pending) return;

    setSubmitError(null);
    submittingRef.current = true;
    setPending(true);

    try {
      const updated = await api.super.updateAssignment(account.id, {
        unit_ids: unitIds,
        building_ids: buildingIds,
        can_create_public_buildings:
          account.role === 'LOGAS' ? canCreatePublicBuildings : false,
        expected_version: account.assignment.version,
      });

      submittingRef.current = false;
      setPending(false);
      toast({
        tone: 'success',
        title: 'Assignment diperbarui',
        message: `Cakupan ${account.full_name} berhasil disimpan dan sesi aktifnya disegarkan.`,
      });
      await onSaved?.(updated.data);
      close();
    } catch (err: unknown) {
      submittingRef.current = false;
      setPending(false);

      if (
        isApiError(err) &&
        err.status === 409 &&
        err.code === 'STALE_VERSION'
      ) {
        replace('stale-conflict', {
          title: 'Assignment telah diperbarui',
          message: err.message,
          deltaItems: [
            {
              label: 'Akun',
              before: `${account.full_name} (v${account.assignment.version})`,
              after: 'Versi assignment terbaru tersedia',
            },
          ],
          onReload: async () => {
            await onSaved?.();
          },
          onBack: close,
        });
        return;
      }

      setSubmitError(
        isApiError(err) || err instanceof Error
          ? err.message
          : 'Assignment tidak dapat disimpan.',
      );
    }
  };

  const ditmawaUnits = units.filter((u) => u.type === 'DITMAWA');
  const logasUnits = units.filter((u) => u.type === 'LOGAS');
  const publicBuildings = buildings.filter((b) => b.facility_type === 'PUBLIC');
  const facultyUnits = units.filter((u) => u.type === 'FACULTY');
  const facultyBuildings = buildings.filter(
    (b) => b.facility_type === 'FACULTY' && unitIds.includes(b.owner_unit_id),
  );

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="flex min-h-0 flex-1 flex-col"
    >
      <OverlayHeader
        title="Kelola assignment petugas"
        description={`${account.full_name} · ${account.email}`}
        icon={<ShieldCheck className="h-5 w-5 text-[var(--primary)]" />}
        onClose={close}
        closeDisabled={pending}
      />

      <OverlayBody className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] px-4 py-3">
          <div className="min-w-0">
            <p className="m-0 text-[12px] font-medium text-[var(--text-secondary)]">
              Peran Akun (Hanya Baca)
            </p>
            <p className="m-0 text-[14px] font-semibold text-[var(--text-primary)]">
              {getRoleLabel(account.role)}
            </p>
          </div>
          <RoleBadge role={account.role} />
        </div>

        <AlertBanner
          tone="warning"
          title="Sesi login petugas akan diakhiri otomatis"
          description="Menyimpan perubahan assignment akan menginvalidasi sesi aktif petugas agar cakupan terbaru langsung berlaku saat login ulang. Sistem juga mencegah pencabutan pengelola aktif terakhir pada unit aktif."
        />

        {removedAssignedUnits.length > 0 ? (
          <AlertBanner
            tone="info"
            title="Pencabutan unit sedang dipilih"
            description="Pastikan unit yang dicabut masih memiliki petugas aktif lain agar tidak ditolak oleh sistem."
          />
        ) : null}

        {loadingRefs ? (
          <p className="text-[13px] text-[var(--text-secondary)]">
            Memuat daftar unit dan gedung…
          </p>
        ) : account.role === 'SUPER_ADMIN' ? (
          <AlertBanner
            tone="neutral"
            title="Super Admin tidak memegang assignment operasional"
            description="Peran Super Admin hanya berlaku untuk tata kelola sistem dan tidak memiliki assignment unit atau gedung."
          />
        ) : account.role === 'DITMAWA' ? (
          <div className="space-y-2 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] p-4">
            <p className="m-0 text-[14px] font-semibold text-[var(--text-primary)]">
              Unit Ditmawa
            </p>
            {ditmawaUnits.map((u) => (
              <Checkbox
                key={u.id}
                label={`${u.name} (${u.code})`}
                checked={unitIds.includes(u.id)}
                onCheckedChange={(c) => toggleUnit(u.id, c === true)}
                disabled={pending}
              />
            ))}
          </div>
        ) : account.role === 'LOGAS' ? (
          <div className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] p-4">
            {logasUnits.length > 0 ? (
              <div className="space-y-1.5">
                <p className="m-0 text-[14px] font-semibold text-[var(--text-primary)]">
                  Unit LOGAS/ASUS
                </p>
                {logasUnits.map((u) => (
                  <Checkbox
                    key={u.id}
                    label={`${u.name} (${u.code})`}
                    checked={unitIds.includes(u.id)}
                    onCheckedChange={(c) => toggleUnit(u.id, c === true)}
                    disabled={pending}
                  />
                ))}
              </div>
            ) : null}

            <div className="space-y-2">
              <p className="m-0 text-[14px] font-semibold text-[var(--text-primary)]">
                Gedung Fasilitas Umum
              </p>
              <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                {publicBuildings.map((b) => {
                  const isTarget = initialBuildingId === b.id;
                  return (
                    <Checkbox
                      key={b.id}
                      label={
                        <span className="inline-flex flex-wrap items-center gap-1.5">
                          <span>
                            {b.name} ({b.code})
                          </span>
                          {isTarget ? (
                            <ToneBadge
                              tone="warning"
                              icon="TriangleAlert"
                              label="Target penugasan"
                            />
                          ) : null}
                        </span>
                      }
                      description={b.location}
                      checked={buildingIds.includes(b.id)}
                      onCheckedChange={(c) => toggleBuilding(b.id, c === true)}
                      disabled={pending}
                    />
                  );
                })}
              </div>
            </div>

            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] px-3.5 py-2.5">
              <Switch
                label="Izinkan membuat gedung fasilitas umum baru"
                description="Opsi ini hanya tersedia untuk peran Admin LOGAS/ASUS."
                checked={canCreatePublicBuildings}
                onCheckedChange={setCanCreatePublicBuildings}
                disabled={pending}
              />
            </div>
          </div>
        ) : (
          <div className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] p-4">
            <div className="space-y-1.5">
              <p className="m-0 text-[14px] font-semibold text-[var(--text-primary)]">
                Fakultas yang Dikelola
              </p>
              {facultyUnits.map((u) => (
                <Checkbox
                  key={u.id}
                  label={`${u.name} (${u.code})`}
                  checked={unitIds.includes(u.id)}
                  onCheckedChange={(c) => toggleUnit(u.id, c === true)}
                  disabled={pending}
                />
              ))}
            </div>

            {facultyBuildings.length > 0 ? (
              <div className="space-y-1.5">
                <p className="m-0 text-[14px] font-semibold text-[var(--text-primary)]">
                  Gedung Fakultas Terkait
                </p>
                <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                  {facultyBuildings.map((b) => (
                    <Checkbox
                      key={b.id}
                      label={`${b.name} (${b.code})`}
                      description={b.location}
                      checked={buildingIds.includes(b.id)}
                      onCheckedChange={(c) => toggleBuilding(b.id, c === true)}
                      disabled={pending}
                    />
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        )}

        {submitError ? (
          <AlertBanner
            tone="danger"
            title="Perubahan assignment ditolak"
            description={submitError}
          />
        ) : null}
      </OverlayBody>

      <OverlayFooter>
        <Button variant="secondary" onClick={close} disabled={pending}>
          Batal
        </Button>
        {account.role !== 'SUPER_ADMIN' ? (
          <Button
            type="submit"
            variant="primary"
            pending={pending}
            pendingLabel="Menyimpan assignment…"
          >
            Simpan Assignment
          </Button>
        ) : null}
      </OverlayFooter>
    </form>
  );
}
