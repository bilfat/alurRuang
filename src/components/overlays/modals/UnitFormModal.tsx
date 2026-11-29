'use client';

// PRD Ref: M34, S03; Design Ref: §8.1, §12.6, §13
// Create or edit unit/faculty modal. Prevents duplicating central units
// (DITMAWA / LOGAS) and warns about active room dependencies before deactivation.

import * as React from 'react';
import { Network } from 'lucide-react';
import { api, isApiError } from '@/lib/api';
import {
  AlertBanner,
  Button,
  Select,
  Switch,
  TextInput,
  Textarea,
} from '@/components/ui';
import { useToast } from '../ToastContext';
import {
  OverlayBody,
  OverlayFooter,
  OverlayHeader,
} from '../OverlayHost';
import type { OverlayInjectedProps, UnitFormModalProps } from '../registry';
import type { UnitType } from '@/types/domain';

const UNIT_TYPE_OPTIONS: Array<{ value: UnitType; label: string }> = [
  { value: 'FACULTY', label: 'Fakultas' },
  { value: 'DITMAWA', label: 'Unit Pusat — Ditmawa' },
  { value: 'LOGAS', label: 'Unit Pusat — LOGAS/ASUS' },
];

export function UnitFormModal({
  mode,
  unit,
  existingUnits = [],
  onSaved,
  close,
  setPending,
  pending,
}: UnitFormModalProps & OverlayInjectedProps) {
  const { toast } = useToast();

  const [code, setCode] = React.useState(unit?.code ?? '');
  const [name, setName] = React.useState(unit?.name ?? '');
  const [type, setType] = React.useState<UnitType>(unit?.type ?? 'FACULTY');
  const [description, setDescription] = React.useState(unit?.description ?? '');
  const [isActive, setIsActive] = React.useState(unit?.is_active ?? true);

  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>(
    {},
  );
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const submittingRef = React.useRef(false);

  const hasActiveCentralDuplicate = React.useMemo(() => {
    if (mode !== 'create') return false;
    if (type !== 'DITMAWA' && type !== 'LOGAS') return false;
    return existingUnits.some((u) => u.type === type && u.is_active);
  }, [mode, type, existingUnits]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submittingRef.current || pending) return;

    const nextErrors: Record<string, string> = {};
    const cleanCode = code.trim().toUpperCase();
    const cleanName = name.trim();

    if (mode === 'create') {
      if (cleanCode.length < 2) {
        nextErrors.code = 'Kode unit minimal 2 karakter.';
      } else if (!/^[A-Z0-9_-]+$/.test(cleanCode)) {
        nextErrors.code =
          'Kode unit hanya boleh memuat huruf, angka, tanda hubung, atau garis bawah.';
      }
    }

    if (cleanName.length < 3) {
      nextErrors.name = 'Nama unit minimal 3 karakter.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setSubmitError(null);
    submittingRef.current = true;
    setPending(true);

    try {
      if (mode === 'create') {
        const res = await api.super.createUnit({
          code: cleanCode,
          name: cleanName,
          type,
          description: description.trim() || undefined,
        });
        submittingRef.current = false;
        setPending(false);
        toast({
          tone: 'success',
          title: 'Unit baru ditambahkan',
          message: `${res.data.name} (${res.data.code}) siap menerima assignment petugas.`,
        });
        await onSaved?.(res.data);
        close();
        return;
      }

      if (!unit) return;
      const res = await api.super.updateUnit(unit.id, {
        name: cleanName,
        description: description.trim(),
        is_active: isActive,
      });
      submittingRef.current = false;
      setPending(false);
      toast({
        tone: 'success',
        title: 'Data unit diperbarui',
        message: `Perubahan pada ${res.data.name} telah disimpan.`,
      });
      await onSaved?.(res.data);
      close();
    } catch (err: unknown) {
      submittingRef.current = false;
      setPending(false);

      if (isApiError(err) && err.field_errors) {
        setFieldErrors(err.field_errors);
      }

      setSubmitError(
        isApiError(err) || err instanceof Error
          ? err.message
          : 'Data unit belum dapat disimpan.',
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
        title={mode === 'create' ? 'Tambah unit atau fakultas' : 'Ubah data unit'}
        description={
          mode === 'create'
            ? 'Unit digunakan untuk mengelompokkan kepemilikan fasilitas dan assignment petugas.'
            : `${unit?.code ?? ''} · ${unit?.type === 'FACULTY' ? 'Fakultas' : 'Unit Pusat'}`
        }
        icon={<Network className="h-5 w-5 text-[var(--primary)]" />}
        onClose={close}
        closeDisabled={pending}
      />

      <OverlayBody className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextInput
            label="Kode unit"
            required
            value={code}
            onChange={(e) => {
              setCode(e.target.value.toUpperCase());
              if (fieldErrors.code) setFieldErrors((p) => ({ ...p, code: '' }));
            }}
            placeholder="Contoh: UNIT-FTI"
            readOnly={mode === 'edit'}
            disabled={pending || mode === 'edit'}
            error={fieldErrors.code || undefined}
          />

          <Select
            label="Tipe unit"
            required
            value={type}
            onChange={(e) => {
              setType(e.target.value as UnitType);
              setSubmitError(null);
            }}
            options={UNIT_TYPE_OPTIONS}
            disabled={pending || mode === 'edit'}
          />
        </div>

        {hasActiveCentralDuplicate ? (
          <AlertBanner
            tone="warning"
            title="Unit pusat bertipe sama sudah aktif"
            description="Sistem hanya mengizinkan satu unit pusat aktif untuk masing-masing tipe Ditmawa dan LOGAS/ASUS."
          />
        ) : null}

        <TextInput
          label="Nama unit atau fakultas"
          required
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (fieldErrors.name) setFieldErrors((p) => ({ ...p, name: '' }));
          }}
          placeholder="Contoh: Fakultas Teknik Industri"
          error={fieldErrors.name || undefined}
          disabled={pending}
        />

        <Textarea
          label="Deskripsi tanggung jawab unit"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Ringkasan cakupan fasilitas atau peran unit…"
          rows={3}
          maxLength={400}
          showCount
          disabled={pending}
        />

        {mode === 'edit' && unit ? (
          <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] px-4 py-3">
            <Switch
              label="Status unit aktif"
              description={
                typeof unit.facility_count === 'number' &&
                unit.facility_count > 0
                  ? `Unit ini masih memiliki ${unit.facility_count} ruangan aktif sehingga tidak dapat dinonaktifkan sebelum ruangan dialihkan atau dinonaktifkan.`
                  : 'Unit nonaktif tidak dapat menerima penugasan baru.'
              }
              checked={isActive}
              onCheckedChange={setIsActive}
              disabled={pending}
            />
          </div>
        ) : null}

        {submitError ? (
          <AlertBanner
            tone="danger"
            title="Penyimpanan unit ditolak"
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
          pendingLabel="Menyimpan…"
          disabled={hasActiveCentralDuplicate}
        >
          {mode === 'create' ? 'Tambah Unit' : 'Simpan Perubahan'}
        </Button>
      </OverlayFooter>
    </form>
  );
}
