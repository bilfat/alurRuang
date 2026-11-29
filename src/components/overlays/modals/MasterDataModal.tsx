'use client';

// PRD Ref: M36, S05; Design Ref: §8.1, §12.6, §13
// Master data modal for creating/editing master amenities and event category labels.

import * as React from 'react';
import { Tags } from 'lucide-react';
import { api, isApiError } from '@/lib/api';
import { AlertBanner, Button, TextInput } from '@/components/ui';
import { useToast } from '../ToastContext';
import {
  OverlayBody,
  OverlayFooter,
  OverlayHeader,
} from '../OverlayHost';
import type {
  MasterDataModalProps,
  OverlayInjectedProps,
} from '../registry';

export function MasterDataModal({
  kind,
  mode,
  configVersion,
  existingAmenities = [],
  initialAmenityName = '',
  eventCategory,
  onSaved,
  close,
  replace,
  setPending,
  pending,
}: MasterDataModalProps & OverlayInjectedProps) {
  const { toast } = useToast();

  const [nameValue, setNameValue] = React.useState(
    kind === 'event-category'
      ? (eventCategory?.label ?? '')
      : initialAmenityName,
  );
  const [nameError, setNameError] = React.useState<string | null>(null);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const submittingRef = React.useRef(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submittingRef.current || pending) return;

    const clean = nameValue.trim();
    if (clean.length < 2) {
      setNameError(
        kind === 'amenity'
          ? 'Nama fasilitas minimal 2 karakter.'
          : 'Label kategori kegiatan minimal 2 karakter.',
      );
      return;
    }

    setNameError(null);
    setSubmitError(null);
    submittingRef.current = true;
    setPending(true);

    try {
      if (kind === 'amenity') {
        if (mode === 'create') {
          const res = await api.super.addMasterAmenity({
            name: clean,
            expected_version: configVersion,
          });
          submittingRef.current = false;
          setPending(false);
          toast({
            tone: 'success',
            title: 'Fasilitas master ditambahkan',
            message: `"${clean}" kini tersedia di katalog fasilitas ruangan.`,
          });
          await onSaved?.(res.data);
          close();
          return;
        }

        const duplicate = existingAmenities.some(
          (a) =>
            a.toLowerCase() === clean.toLowerCase() &&
            a.toLowerCase() !== initialAmenityName.toLowerCase(),
        );
        if (duplicate) {
          submittingRef.current = false;
          setPending(false);
          setNameError('Nama fasilitas tersebut sudah ada di katalog.');
          return;
        }

        const nextAmenities = existingAmenities.map((a) =>
          a === initialAmenityName ? clean : a,
        );
        const res = await api.super.updateConfig({
          amenities_catalog: nextAmenities,
          expected_version: configVersion,
        });
        submittingRef.current = false;
        setPending(false);
        toast({
          tone: 'success',
          title: 'Fasilitas master diperbarui',
          message: `Label fasilitas diubah menjadi "${clean}". Referensi historis tetap terjaga.`,
        });
        await onSaved?.(res.data);
        close();
        return;
      }

      if (!eventCategory) return;
      const res = await api.super.updateMasterEventCategory({
        code: eventCategory.code,
        label: clean,
        expected_version: configVersion,
      });
      submittingRef.current = false;
      setPending(false);
      toast({
        tone: 'success',
        title: 'Kategori kegiatan diperbarui',
        message: `Label untuk ${eventCategory.code} disimpan.`,
      });
      await onSaved?.(res.data);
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
          title: 'Konfigurasi telah diperbarui',
          message: err.message,
          onReload: async () => {
            const latest = await api.super.getConfig();
            await onSaved?.(latest.data);
          },
          onBack: close,
        });
        return;
      }

      setSubmitError(
        isApiError(err) || err instanceof Error
          ? err.message
          : 'Data master belum dapat disimpan.',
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
        title={
          kind === 'amenity'
            ? mode === 'create'
              ? 'Tambah fasilitas master'
              : 'Ubah fasilitas master'
            : 'Ubah label kategori kegiatan'
        }
        description={
          kind === 'event-category' && eventCategory
            ? `Kode kategori: ${eventCategory.code}`
            : 'Daftar fasilitas standar yang dapat dipilih pada profil ruangan dan pengajuan.'
        }
        icon={<Tags className="h-5 w-5 text-[var(--primary)]" />}
        onClose={close}
        closeDisabled={pending}
      />

      <OverlayBody className="space-y-4">
        {kind === 'event-category' && eventCategory ? (
          <TextInput
            label="Kode kategori"
            value={eventCategory.code}
            readOnly
            disabled
          />
        ) : null}

        <TextInput
          label={
            kind === 'amenity'
              ? 'Nama fasilitas ruangan'
              : 'Label tampilan kategori'
          }
          required
          value={nameValue}
          onChange={(e) => {
            setNameValue(e.target.value);
            if (nameError) setNameError(null);
          }}
          placeholder={
            kind === 'amenity'
              ? 'Contoh: Layar LED Utama'
              : 'Contoh: Seminar & Kuliah Umum'
          }
          error={nameError ?? undefined}
          helperText="Perubahan label master tidak menghapus data historis pengajuan atau ruangan yang sudah tercatat."
          disabled={pending}
        />

        {submitError ? (
          <AlertBanner
            tone="danger"
            title="Penyimpanan gagal"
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
        >
          {mode === 'create' ? 'Tambahkan' : 'Simpan'}
        </Button>
      </OverlayFooter>
    </form>
  );
}
