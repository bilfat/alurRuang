'use client';

// PRD Ref: S05, M17, M23, M31, M36; Design Ref: §8.1, §8.3, §12.6
// Super Admin Configuration & Master Data:
// - Kategori & Fasilitas (M36 add/edit + M17 deactivate preserving historical refs)
// - Policy Global (lead time, buffer, duration, upload limits, offer expiry, material change reset -> M31 diff)
// - Konten Publik (official contact label, privacy/consent versions -> M31 diff)
// - Mode Demo (STRICTLY READ-ONLY simulation status & prototype disclaimer — ZERO reset/fault/quick-login buttons!)

import * as React from 'react';
import {
  Info,
  Pencil,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { api, isApiError } from '@/lib/api';
import { DB_SCHEMA_VERSION, subscribeDb } from '@/lib/engine/db';
import {
  extractWibDateAndTime,
  formatWibDateTime,
  toWibIso,
} from '@/lib/ui/date-time';
import { useAdminSession } from '@/components/shell/AdminSessionContext';
import { useOverlay } from '@/components/overlays/OverlayContext';
import { useToast } from '@/components/overlays/ToastContext';
import {
  AlertBanner,
  Button,
  ErrorState,
  KeyValueList,
  NumberInput,
  SectionCard,
  Skeleton,
  Switch,
  Tabs,
  TextInput,
  ToneBadge,
} from '@/components/ui';
import type { PolicyDiffRow } from '@/components/overlays/registry';
import type { GlobalConfig } from '@/types/domain';

type ConfigTab = 'master' | 'policy' | 'public-content' | 'demo';

interface PolicyDraft {
  minLeadHours: string;
  maxLeadDays: string;
  maxDurationHours: string;
  bufferMinutes: string;
  offerExpiryHours: string;
  maxUploadMb: string;
  materialChangeResetsLetter: boolean;
  effectiveDateYmd: string;
}

interface PublicContentDraft {
  consentPolicyVersion: string;
  privacyNoticeVersion: string;
  enablePublicTrackingSummary: boolean;
  officialContactLabel: string;
}

function buildPolicyDraft(cfg: GlobalConfig): PolicyDraft {
  const effectiveParts = extractWibDateAndTime(cfg.effective_at);
  return {
    minLeadHours: String(cfg.default_min_lead_time_hours),
    maxLeadDays: String(cfg.default_max_lead_time_days),
    maxDurationHours: String(cfg.default_max_duration_hours),
    bufferMinutes: String(cfg.default_buffer_minutes),
    offerExpiryHours: String(cfg.default_offer_expiry_hours),
    maxUploadMb: String(cfg.max_upload_size_mb),
    materialChangeResetsLetter: cfg.material_change_resets_letter,
    effectiveDateYmd: effectiveParts?.date ?? '2026-12-01',
  };
}

function buildPublicContentDraft(cfg: GlobalConfig): PublicContentDraft {
  return {
    consentPolicyVersion: cfg.consent_policy_version,
    privacyNoticeVersion: cfg.privacy_notice_version,
    enablePublicTrackingSummary: cfg.enable_public_tracking_summary,
    officialContactLabel:
      cfg.official_contact_label ??
      'Layanan Peminjaman Ruang Kampus (Ditmawa & LOGAS/ASUS)',
  };
}

export function GlobalConfigManager() {
  const { setIsDirty } = useAdminSession();
  const { openOverlay } = useOverlay();
  const { toast } = useToast();

  const [config, setConfig] = React.useState<GlobalConfig | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [refreshTick, setRefreshTick] = React.useState(0);

  const [activeTab, setActiveTab] = React.useState<ConfigTab>('master');
  const [policyDraft, setPolicyDraft] = React.useState<PolicyDraft | null>(
    null,
  );
  const [publicDraft, setPublicDraft] =
    React.useState<PublicContentDraft | null>(null);
  const [policyValidationError, setPolicyValidationError] = React.useState<
    string | null
  >(null);

  React.useEffect(() => {
    return subscribeDb(() => {
      setRefreshTick((t) => t + 1);
    });
  }, []);

  const loadConfig = React.useCallback(async () => {
    setError(null);
    try {
      const res = await api.super.getConfig();
      setConfig(res.data);
      setPolicyDraft(buildPolicyDraft(res.data));
      setPublicDraft(buildPublicContentDraft(res.data));
    } catch (err: unknown) {
      setError(
        isApiError(err)
          ? err.message
          : 'Konfigurasi sistem tidak dapat dimuat saat ini.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadConfig();
  }, [loadConfig, refreshTick]);

  const policyDiffs = React.useMemo<PolicyDiffRow[]>(() => {
    if (!config || !policyDraft) return [];
    const diffs: PolicyDiffRow[] = [];
    const origEffective =
      extractWibDateAndTime(config.effective_at)?.date ?? '';

    if (
      Number(policyDraft.minLeadHours) !== config.default_min_lead_time_hours
    ) {
      diffs.push({
        field: 'Lead time minimum',
        before: `${config.default_min_lead_time_hours} jam`,
        after: `${policyDraft.minLeadHours} jam`,
      });
    }
    if (Number(policyDraft.maxLeadDays) !== config.default_max_lead_time_days) {
      diffs.push({
        field: 'Batas pengajuan maksimum',
        before: `${config.default_max_lead_time_days} hari`,
        after: `${policyDraft.maxLeadDays} hari`,
      });
    }
    if (
      Number(policyDraft.maxDurationHours) !== config.default_max_duration_hours
    ) {
      diffs.push({
        field: 'Durasi kegiatan maksimum',
        before: `${config.default_max_duration_hours} jam`,
        after: `${policyDraft.maxDurationHours} jam`,
      });
    }
    if (Number(policyDraft.bufferMinutes) !== config.default_buffer_minutes) {
      diffs.push({
        field: 'Jeda antar kegiatan',
        before: `${config.default_buffer_minutes} menit`,
        after: `${policyDraft.bufferMinutes} menit`,
      });
    }
    if (
      Number(policyDraft.offerExpiryHours) !==
      config.default_offer_expiry_hours
    ) {
      diffs.push({
        field: 'Masa berlaku tawaran alternatif',
        before: `${config.default_offer_expiry_hours} jam`,
        after: `${policyDraft.offerExpiryHours} jam`,
      });
    }
    if (Number(policyDraft.maxUploadMb) !== config.max_upload_size_mb) {
      diffs.push({
        field: 'Batas ukuran berkas PDF',
        before: `${config.max_upload_size_mb} MB`,
        after: `${policyDraft.maxUploadMb} MB`,
      });
    }
    if (
      policyDraft.materialChangeResetsLetter !==
      config.material_change_resets_letter
    ) {
      diffs.push({
        field: 'Reset surat saat pemulihan material',
        before: config.material_change_resets_letter ? 'Aktif' : 'Nonaktif',
        after: policyDraft.materialChangeResetsLetter ? 'Aktif' : 'Nonaktif',
      });
    }
    if (policyDraft.effectiveDateYmd !== origEffective) {
      diffs.push({
        field: 'Tanggal berlaku efektif (WIB)',
        before: origEffective || '—',
        after: policyDraft.effectiveDateYmd,
      });
    }
    return diffs;
  }, [config, policyDraft]);

  const publicContentDiffs = React.useMemo<PolicyDiffRow[]>(() => {
    if (!config || !publicDraft) return [];
    const diffs: PolicyDiffRow[] = [];
    if (
      publicDraft.consentPolicyVersion.trim() !== config.consent_policy_version
    ) {
      diffs.push({
        field: 'Versi pernyataan persetujuan',
        before: config.consent_policy_version,
        after: publicDraft.consentPolicyVersion.trim(),
      });
    }
    if (
      publicDraft.privacyNoticeVersion.trim() !== config.privacy_notice_version
    ) {
      diffs.push({
        field: 'Versi pemberitahuan privasi',
        before: config.privacy_notice_version,
        after: publicDraft.privacyNoticeVersion.trim(),
      });
    }
    if (
      publicDraft.enablePublicTrackingSummary !==
      config.enable_public_tracking_summary
    ) {
      diffs.push({
        field: 'Ringkasan pelacakan publik',
        before: config.enable_public_tracking_summary ? 'Aktif' : 'Nonaktif',
        after: publicDraft.enablePublicTrackingSummary ? 'Aktif' : 'Nonaktif',
      });
    }
    const prevContact =
      config.official_contact_label ??
      'Layanan Peminjaman Ruang Kampus (Ditmawa & LOGAS/ASUS)';
    if (publicDraft.officialContactLabel.trim() !== prevContact) {
      diffs.push({
        field: 'Label kontak resmi layanan',
        before: prevContact,
        after: publicDraft.officialContactLabel.trim(),
      });
    }
    return diffs;
  }, [config, publicDraft]);

  const hasUnsavedChanges =
    policyDiffs.length > 0 || publicContentDiffs.length > 0;

  React.useEffect(() => {
    setIsDirty(hasUnsavedChanges);
  }, [hasUnsavedChanges, setIsDirty]);

  React.useEffect(() => {
    return () => {
      setIsDirty(false);
    };
  }, [setIsDirty]);

  const handleSavePolicyClick = () => {
    if (!config || !policyDraft) return;
    const minLead = Number(policyDraft.minLeadHours);
    const maxLead = Number(policyDraft.maxLeadDays);
    const maxDur = Number(policyDraft.maxDurationHours);
    const bufMin = Number(policyDraft.bufferMinutes);
    const offerHrs = Number(policyDraft.offerExpiryHours);
    const maxMb = Number(policyDraft.maxUploadMb);

    if (
      !Number.isFinite(minLead) ||
      minLead < 0 ||
      !Number.isFinite(maxLead) ||
      maxLead < 1 ||
      !Number.isFinite(maxDur) ||
      maxDur < 1 ||
      maxDur > 24 ||
      !Number.isFinite(bufMin) ||
      bufMin < 0 ||
      bufMin > 240 ||
      !Number.isFinite(offerHrs) ||
      offerHrs < 1 ||
      !Number.isFinite(maxMb) ||
      maxMb < 1 ||
      maxMb > 50
    ) {
      setPolicyValidationError(
        'Periksa kembali nilai numerik kebijakan (jeda 0–240 menit, durasi 1–24 jam, unggahan 1–50 MB).',
      );
      return;
    }

    setPolicyValidationError(null);
    if (
      !policyDraft.effectiveDateYmd ||
      !/^\d{4}-\d{2}-\d{2}$/.test(policyDraft.effectiveDateYmd)
    ) {
      setPolicyValidationError('Tanggal mulai berlaku kebijakan wajib diisi.');
      return;
    }
    const effectiveIso = toWibIso(policyDraft.effectiveDateYmd, '00:00');

    openOverlay('policy-diff', {
      title: 'Konfirmasi Perubahan Kebijakan Global',
      description:
        'Tinjau perubahan nilai default sebelum diterapkan ke aturan pengajuan baru.',
      effectiveAt: effectiveIso,
      diffs: policyDiffs,
      dependencies: [
        'Booking yang sudah berstatus terkonfirmasi tidak berubah oleh pembaruan kebijakan global ini.',
        'Ruangan dengan aturan kustom (override) tetap menggunakan pengaturannya sampai disinkronkan ulang.',
      ],
      requireReason: true,
      reasonLabel: 'Catatan perubahan kebijakan untuk audit',
      confirmLabel: 'Terapkan Kebijakan',
      onConfirm: async () => {
        const res = await api.super.updateConfig({
          default_min_lead_time_hours: minLead,
          default_max_lead_time_days: maxLead,
          default_max_duration_hours: maxDur,
          default_buffer_minutes: bufMin,
          default_offer_expiry_hours: offerHrs,
          max_upload_size_mb: maxMb,
          material_change_resets_letter: policyDraft.materialChangeResetsLetter,
          effective_at: effectiveIso,
          expected_version: config.version,
        });
        setConfig(res.data);
        setPolicyDraft(buildPolicyDraft(res.data));
        setIsDirty(false);
        toast({
          tone: 'success',
          title: 'Kebijakan global diperbarui',
          message: `Konfigurasi versi v${res.version} telah disimpan.`,
        });
      },
    });
  };

  const handleSavePublicContentClick = () => {
    if (!config || !publicDraft) return;
    if (
      publicDraft.consentPolicyVersion.trim().length < 2 ||
      publicDraft.privacyNoticeVersion.trim().length < 2
    ) {
      toast({
        tone: 'danger',
        title: 'Versi dokumen tidak valid',
        message: 'Versi persetujuan dan privasi wajib diisi.',
      });
      return;
    }

    openOverlay('policy-diff', {
      title: 'Konfirmasi Pembaruan Konten Publik',
      description:
        'Periksa perubahan versi persetujuan privasi dan visibilitas pelacakan publik.',
      effectiveAt: config.effective_at,
      diffs: publicContentDiffs,
      dependencies: [
        'Pengajuan yang sudah dikirim tetap menyimpan versi persetujuan saat pengiriman dilakukan.',
      ],
      requireReason: false,
      confirmLabel: 'Simpan Konten Publik',
      onConfirm: async () => {
        const res = await api.super.updateConfig({
          consent_policy_version: publicDraft.consentPolicyVersion.trim(),
          privacy_notice_version: publicDraft.privacyNoticeVersion.trim(),
          enable_public_tracking_summary:
            publicDraft.enablePublicTrackingSummary,
          official_contact_label: publicDraft.officialContactLabel.trim(),
          expected_version: config.version,
        });
        setConfig(res.data);
        setPublicDraft(buildPublicContentDraft(res.data));
        setIsDirty(false);
        toast({
          tone: 'success',
          title: 'Konten publik diperbarui',
          message: `Perubahan versi v${res.version} telah diterapkan.`,
        });
      },
    });
  };

  const handleRemoveAmenity = (amenityName: string) => {
    if (!config) return;
    openOverlay('deactivate-confirm', {
      entityLabel: 'Fasilitas Master',
      entityName: amenityName,
      actionLabel: 'Nonaktifkan dari Katalog',
      dependencies: [
        {
          label:
            'Referensi historis pada ruangan dan pengajuan lama tetap dipertahankan tanpa menghapus data yang sudah tersimpan.',
          blocking: false,
        },
      ],
      requireReason: false,
      onConfirm: async () => {
        const nextList = config.amenities_catalog.filter(
          (a) => a !== amenityName,
        );
        const res = await api.super.updateConfig({
          amenities_catalog: nextList,
          expected_version: config.version,
        });
        setConfig(res.data);
        toast({
          tone: 'info',
          title: 'Fasilitas dihapus dari katalog baru',
          message: `"${amenityName}" tidak lagi muncul pada pilihan katalog baru; referensi historis tetap terjaga.`,
        });
      },
    });
  };

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <h1 className="heading-2 text-[var(--text-primary)]">
            Konfigurasi &amp; Master Data
          </h1>
          <p className="max-w-[72ch] text-[14px] leading-[22px] text-[var(--text-secondary)]">
            Kelola master fasilitas &amp; kategori kegiatan, aturan bawaan
            global, versi persetujuan publik, serta informasi status layanan.
          </p>
        </div>

        {config ? (
          <ToneBadge
            tone="info"
            icon="Info"
            label={`Versi konfigurasi v${config.version}`}
          />
        ) : null}
      </div>

      {error ? (
        <ErrorState description={error} onRetry={() => void loadConfig()} />
      ) : null}

      <Tabs
        ariaLabel="Bagian konfigurasi sistem"
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as ConfigTab)}
        items={[
          { value: 'master', label: 'Kategori & Fasilitas' },
          { value: 'policy', label: 'Policy Global' },
          { value: 'public-content', label: 'Konten Publik' },
          { value: 'demo', label: 'Status Layanan' },
        ]}
      />

      {loading || !config ? (
        <div className="space-y-4">
          <Skeleton className="h-44 w-full" />
          <Skeleton className="h-44 w-full" />
        </div>
      ) : null}

      {!loading && config && activeTab === 'master' ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <SectionCard
            title="Katalog Fasilitas Ruangan"
            description="Master fasilitas standar yang tersedia saat mendaftarkan ruangan atau mengajukan kebutuhan kegiatan."
            action={
              <Button
                variant="primary"
                size="sm"
                leadingIcon={<Plus className="h-4 w-4" />}
                onClick={() =>
                  openOverlay('master-data-form', {
                    kind: 'amenity',
                    mode: 'create',
                    configVersion: config.version,
                    existingAmenities: config.amenities_catalog,
                    onSaved: (nextCfg) => setConfig(nextCfg),
                  })
                }
              >
                Tambah Fasilitas
              </Button>
            }
          >
            <ul className="m-0 list-none divide-y divide-[var(--border-subtle)] p-0">
              {config.amenities_catalog.map((amenity) => (
                <li
                  key={amenity}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                >
                  <span className="text-[14px] font-medium text-[var(--text-primary)]">
                    {amenity}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="ghost"
                      size="sm"
                      leadingIcon={<Pencil className="h-3.5 w-3.5" />}
                      onClick={() =>
                        openOverlay('master-data-form', {
                          kind: 'amenity',
                          mode: 'edit',
                          configVersion: config.version,
                          existingAmenities: config.amenities_catalog,
                          initialAmenityName: amenity,
                          onSaved: (nextCfg) => setConfig(nextCfg),
                        })
                      }
                    >
                      Ubah
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      leadingIcon={<Trash2 className="h-3.5 w-3.5" />}
                      onClick={() => handleRemoveAmenity(amenity)}
                    >
                      Nonaktifkan
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </SectionCard>

          <SectionCard
            title="Kategori Kegiatan"
            description="Label kategori kegiatan pada formulir pengajuan dan pelacakan publik. Kode sistem bersifat tetap agar data historis tetap konsisten."
          >
            <ul className="m-0 list-none divide-y divide-[var(--border-subtle)] p-0">
              {config.event_categories.map((cat) => (
                <li
                  key={cat.code}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="m-0 text-[14px] font-semibold text-[var(--text-primary)]">
                      {cat.label}
                    </p>
                    <p className="mono-ref m-0 text-[12px] text-[var(--text-secondary)]">
                      {cat.code}
                    </p>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    leadingIcon={<Pencil className="h-3.5 w-3.5" />}
                    onClick={() =>
                      openOverlay('master-data-form', {
                        kind: 'event-category',
                        mode: 'edit',
                        configVersion: config.version,
                        eventCategory: cat,
                        onSaved: (nextCfg) => setConfig(nextCfg),
                      })
                    }
                  >
                    Ubah Label
                  </Button>
                </li>
              ))}
            </ul>
          </SectionCard>
        </div>
      ) : null}

      {!loading && config && policyDraft && activeTab === 'policy' ? (
        <SectionCard
          title="Kebijakan Default Global"
          description="Aturan dasar penjadwalan dan unggahan berkas. Penyimpanan perubahan melalui pratinjau selisih dan tidak mengubah booking yang sudah terkonfirmasi."
        >
          <div className="space-y-5">
            <AlertBanner
              tone="info"
              title="Perlindungan booking terkonfirmasi"
              description="Perubahan batas waktu, jeda antar kegiatan, atau durasi maksimum berlaku sejak tanggal efektif yang ditetapkan dan tidak membatalkan jadwal yang sudah terkonfirmasi."
            />

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              <NumberInput
                label="Lead time minimum"
                unit="jam"
                min={0}
                value={policyDraft.minLeadHours}
                onChange={(e) =>
                  setPolicyDraft((p) =>
                    p ? { ...p, minLeadHours: e.target.value } : p,
                  )
                }
              />
              <NumberInput
                label="Batas pengajuan maksimum"
                unit="hari"
                min={1}
                value={policyDraft.maxLeadDays}
                onChange={(e) =>
                  setPolicyDraft((p) =>
                    p ? { ...p, maxLeadDays: e.target.value } : p,
                  )
                }
              />
              <NumberInput
                label="Durasi kegiatan maksimum"
                unit="jam"
                min={1}
                max={24}
                value={policyDraft.maxDurationHours}
                onChange={(e) =>
                  setPolicyDraft((p) =>
                    p ? { ...p, maxDurationHours: e.target.value } : p,
                  )
                }
              />
              <NumberInput
                label="Jeda antar kegiatan (buffer)"
                unit="menit"
                min={0}
                max={240}
                value={policyDraft.bufferMinutes}
                onChange={(e) =>
                  setPolicyDraft((p) =>
                    p ? { ...p, bufferMinutes: e.target.value } : p,
                  )
                }
              />
              <NumberInput
                label="Masa berlaku tawaran alternatif"
                unit="jam"
                min={1}
                value={policyDraft.offerExpiryHours}
                onChange={(e) =>
                  setPolicyDraft((p) =>
                    p ? { ...p, offerExpiryHours: e.target.value } : p,
                  )
                }
              />
              <NumberInput
                label="Batas ukuran unggahan PDF"
                unit="MB"
                min={1}
                max={50}
                value={policyDraft.maxUploadMb}
                onChange={(e) =>
                  setPolicyDraft((p) =>
                    p ? { ...p, maxUploadMb: e.target.value } : p,
                  )
                }
              />
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <TextInput
                label="Tanggal berlaku efektif (WIB)"
                type="date"
                value={policyDraft.effectiveDateYmd}
                onChange={(e) =>
                  setPolicyDraft((p) =>
                    p ? { ...p, effectiveDateYmd: e.target.value } : p,
                  )
                }
                helperText={`Berlaku saat ini: ${formatWibDateTime(config.effective_at)}`}
              />

              <TextInput
                label="Format berkas yang diizinkan"
                value={config.allowed_document_mime_types.join(', ')}
                readOnly
                disabled
                helperText="Format PDF terstandar untuk keamanan dokumen."
              />
            </div>

            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] px-4 py-3">
              <Switch
                label="Perubahan material pemulihan mereset persetujuan surat"
                description="Jika aktif, pemindahan ruangan atau waktu secara material pada fasilitas umum mewajibkan peninjauan ulang surat oleh Ditmawa."
                checked={policyDraft.materialChangeResetsLetter}
                onCheckedChange={(checked) =>
                  setPolicyDraft((p) =>
                    p ? { ...p, materialChangeResetsLetter: checked } : p,
                  )
                }
              />
            </div>

            {policyValidationError ? (
              <AlertBanner
                tone="danger"
                title="Nilai kebijakan belum valid"
                description={policyValidationError}
              />
            ) : null}

            <div className="flex flex-wrap items-center justify-end gap-3 border-t border-[var(--border-subtle)] pt-4">
              <Button
                variant="secondary"
                disabled={policyDiffs.length === 0}
                onClick={() => {
                  setPolicyDraft(buildPolicyDraft(config));
                  setPolicyValidationError(null);
                }}
              >
                Batalkan Draf
              </Button>
              <Button
                variant="primary"
                disabled={policyDiffs.length === 0}
                leadingIcon={<Save className="h-4 w-4" />}
                onClick={handleSavePolicyClick}
              >
                Tinjau &amp; Simpan Kebijakan
              </Button>
            </div>
          </div>
        </SectionCard>
      ) : null}

      {!loading && config && publicDraft && activeTab === 'public-content' ? (
        <SectionCard
          title="Konten Publik & Versi Privasi"
          description="Pengaturan identitas layanan publik, versi naskah persetujuan pemohon, serta visibilitas ringkasan pelacakan."
        >
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <TextInput
                label="Versi pernyataan persetujuan"
                required
                value={publicDraft.consentPolicyVersion}
                onChange={(e) =>
                  setPublicDraft((p) =>
                    p ? { ...p, consentPolicyVersion: e.target.value } : p,
                  )
                }
              />
              <TextInput
                label="Versi pemberitahuan privasi"
                required
                value={publicDraft.privacyNoticeVersion}
                onChange={(e) =>
                  setPublicDraft((p) =>
                    p ? { ...p, privacyNoticeVersion: e.target.value } : p,
                  )
                }
              />
            </div>

            <TextInput
              label="Label kontak resmi layanan"
              value={publicDraft.officialContactLabel}
              onChange={(e) =>
                setPublicDraft((p) =>
                  p ? { ...p, officialContactLabel: e.target.value } : p,
                )
              }
              helperText="Ditampilkan pada halaman panduan dan modal bantuan akses pemohon."
            />

            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] px-4 py-3">
              <Switch
                label="Aktifkan ringkasan pelacakan publik non-sensitif"
                description="Menampilkan status ringkas dan waktu kegiatan tanpa identitas atau dokumen pribadi pada halaman lacak."
                checked={publicDraft.enablePublicTrackingSummary}
                onCheckedChange={(checked) =>
                  setPublicDraft((p) =>
                    p ? { ...p, enablePublicTrackingSummary: checked } : p,
                  )
                }
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3 border-t border-[var(--border-subtle)] pt-4">
              <Button
                variant="secondary"
                disabled={publicContentDiffs.length === 0}
                onClick={() => setPublicDraft(buildPublicContentDraft(config))}
              >
                Batalkan Perubahan
              </Button>
              <Button
                variant="primary"
                disabled={publicContentDiffs.length === 0}
                leadingIcon={<Save className="h-4 w-4" />}
                onClick={handleSavePublicContentClick}
              >
                Tinjau &amp; Simpan Konten
              </Button>
            </div>
          </div>
        </SectionCard>
      ) : null}

      {!loading && config && activeTab === 'demo' ? (
        <SectionCard
          title="Informasi Lingkungan Layanan (Hanya Baca)"
          description="Metadata teknis lingkungan aplikasi saat ini. Panel ini bersifat informasional murni dan tidak menyediakan kontrol reset atau manipulasi status."
          action={
            <ToneBadge tone="info" icon="Info" label="Mode Hanya Baca" />
          }
        >
          <div className="space-y-4">
            <AlertBanner
              tone="info"
              title="Penyimpanan lokal terisolasi pada browser"
              description="AlurRuang mengelola sesi dan status operasional secara lokal di browser untuk kelancaran layanan tata kelola ruangan."
            />

            <div className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface)] p-4">
              <KeyValueList
                columns={2}
                items={[
                  {
                    label: 'Status Lingkungan',
                    value: (
                      <ToneBadge
                        tone="info"
                        icon="Info"
                        label="Aktif · Mode Lokal WIB"
                      />
                    ),
                  },
                  {
                    label: 'Zona Waktu Kanonik',
                    value: 'Asia/Jakarta (WIB)',
                  },
                  {
                    label: 'Versi Skema Penyimpanan',
                    value: `v${DB_SCHEMA_VERSION}`,
                    monospace: true,
                  },
                  {
                    label: 'Versi Konfigurasi Aktif',
                    value: `v${config.version}`,
                    monospace: true,
                  },
                  {
                    label: 'Pembaruan Terakhir Konfigurasi',
                    value: formatWibDateTime(config.updated_at),
                  },
                  {
                    label: 'Kebijakan Keamanan Sesi',
                    value: (
                      <span className="inline-flex items-center gap-1.5 text-[13px] text-[var(--text-primary)]">
                        <ShieldCheck
                          className="h-4 w-4 text-[var(--success-fg)]"
                          aria-hidden="true"
                        />
                        <span>Isolasi peran &amp; audit tereduksi aktif</span>
                      </span>
                    ),
                  },
                ]}
              />
            </div>

            <div className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-3.5 text-[13px] text-[var(--text-secondary)]">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" aria-hidden="true" />
              <p className="m-0 leading-[20px]">
                Seluruh data pemohon, berkas contoh, dan riwayat keputusan pada
                lingkungan ini adalah data sintetis. Panel ini hanya menampilkan
                informasi teknis dan tidak menyediakan kontrol manipulasi basis
                data ataupun pintasan otentikasi.
              </p>
            </div>
          </div>
        </SectionCard>
      ) : null}
    </div>
  );
}
