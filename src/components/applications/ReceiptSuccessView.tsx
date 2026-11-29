'use client';

// PRD Ref: P06, B02, B11; Design Ref: §12.1, §13.1, §16.2
// One-time submission receipt view reading strictly from sessionStorage.
// Displays "Pengajuan diterima — belum booking", reference number, masked/unmasked
// one-time private access code + copy, one-time private link + copy, and next steps.

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  Home,
  KeyRound,
  Link2,
  Search,
} from 'lucide-react';
import { formatWibInterval } from '@/lib/ui/date-time';
import { useToast } from '@/components/overlays/ToastContext';
import {
  AlertBanner,
  Button,
  Card,
  KeyValueList,
  ToneBadge,
} from '@/components/ui';
import {
  copyTextSafely,
  getApprovalRouteLabel,
  readReceiptStorage,
  type StoredReceiptPayload,
} from './applicant-helpers';

export function ReceiptSuccessView() {
  const router = useRouter();
  const { toast } = useToast();

  const [receipt, setReceipt] = React.useState<StoredReceiptPayload | null>(
    null,
  );
  const [checked, setChecked] = React.useState(false);
  const [showCode, setShowCode] = React.useState(false);
  const [origin, setOrigin] = React.useState('');

  React.useEffect(() => {
    const stored = readReceiptStorage();
    if (!stored) {
      router.replace('/lacak');
      return;
    }
    setReceipt(stored);
    if (typeof window !== 'undefined') {
      setOrigin(window.location.origin);
    }
    setChecked(true);
  }, [router]);

  if (!checked || !receipt) {
    return null;
  }

  const privatePath = `/pengajuan/${receipt.application_id}#access=${encodeURIComponent(receipt.guest_access_code)}`;
  const privateLink = origin ? `${origin}${privatePath}` : privatePath;
  const maskedCode = `${receipt.guest_access_code.slice(0, 4)}••••••••••••••••${receipt.guest_access_code.slice(-4)}`;
  const isTwoStage = receipt.approval_route === 'PUBLIC_TWO_STAGE';

  const handleCopy = async (value: string, label: string) => {
    const ok = await copyTextSafely(value);
    if (ok) {
      toast({
        tone: 'success',
        title: 'Disalin',
        message: `${label} berhasil disalin ke papan klip.`,
      });
    } else {
      toast({
        tone: 'info',
        title: 'Salin secara manual',
        message: `Pilih teks ${label.toLowerCase()} lalu salin secara manual.`,
      });
    }
  };

  return (
    <div className="mx-auto max-w-[640px] space-y-6">
      <Card padding="lg" elevated className="space-y-6">
        <div className="flex items-start gap-3.5">
          <div
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[var(--info-bg)] text-[var(--info-fg)]"
            aria-hidden="true"
          >
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <ToneBadge
                tone="info"
                icon="Clock"
                label="Pengajuan diterima — belum booking"
              />
            </div>
            <h1 className="heading-2 text-[var(--text-primary)]">
              Pengajuan Anda telah diterima
            </h1>
            <p className="text-[14px] leading-[22px] text-[var(--text-secondary)]">
              Simpan nomor referensi, kode akses privat, atau tautan privat di
              bawah ini. Kode akses hanya ditampilkan satu kali pada sesi ini.
            </p>
          </div>
        </div>

        <AlertBanner
          tone="info"
          title="Status saat ini belum menjadi booking resmi"
          description={
            isTwoStage
              ? 'Tahap 1: Surat Anda akan diperiksa oleh Ditmawa. Setelah surat disetujui, buka detail pengajuan melalui tautan privat untuk meneruskannya ke pengelola gedung.'
              : 'Pengajuan fasilitas fakultas sedang menunggu pemeriksaan oleh Kemahasiswaan Fakultas. Jadwal baru resmi terpesan setelah surat disetujui dan booking dikonfirmasi.'
          }
        />

        {receipt.warning_pending_overlap_count > 0 ? (
          <AlertBanner
            tone="warning"
            title={`Ada ${receipt.warning_pending_overlap_count} pengajuan lain pada jadwal yang sama`}
            description="Pantau halaman detail privat secara berkala untuk melihat pembaruan status atau penawaran alternatif."
          />
        ) : null}

        {/* Reference + Summary */}
        <div className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
            <div>
              <p className="text-[12px] font-medium text-[var(--text-secondary)]">
                Nomor Referensi Pengajuan
              </p>
              <p className="mono-ref text-[20px] font-bold text-[var(--text-primary)]">
                {receipt.reference}
              </p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              leadingIcon={<Copy className="h-4 w-4" />}
              onClick={() => void handleCopy(receipt.reference, 'Nomor referensi')}
            >
              Salin Referensi
            </Button>
          </div>

          <KeyValueList
            columns={2}
            items={[
              { label: 'Nama Kegiatan', value: receipt.event_name },
              {
                label: 'Ruangan & Gedung',
                value: `${receipt.room_name} · ${receipt.building_name}`,
              },
              {
                label: 'Jadwal (WIB)',
                value: formatWibInterval(receipt.start_iso, receipt.end_iso),
              },
              {
                label: 'Jalur Persetujuan',
                value: getApprovalRouteLabel(receipt.approval_route),
              },
            ]}
          />
        </div>

        {/* One-time Private Access Code & Link */}
        <div className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--warning-border)]/40 bg-[var(--warning-bg)]/50 p-4">
          <div className="flex items-start gap-2.5">
            <KeyRound
              className="mt-0.5 h-5 w-5 shrink-0 text-[var(--warning-fg)]"
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <h2 className="text-[14px] font-semibold text-[var(--warning-fg)]">
                Akses Privat Pengajuan (Hanya Ditampilkan Sekali)
              </h2>
              <p className="mt-0.5 text-[13px] leading-[20px] text-[var(--warning-fg)]">
                Jangan bagikan kode atau tautan ini ke pihak luar. Gunakan untuk
                membuka detail lengkap, mengunduh dokumen, mengajukan ke gedung,
                atau melakukan revisi.
              </p>
            </div>
          </div>

          <div className="space-y-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface)] p-3.5">
            <div className="space-y-1.5">
              <p className="text-[12px] font-semibold text-[var(--text-secondary)]">
                Kode Akses Privat
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <code className="mono-ref min-w-0 flex-1 break-all rounded-[var(--radius-sm)] bg-[var(--slate-100)] px-3 py-2 text-[14px] text-[var(--text-primary)]">
                  {showCode ? receipt.guest_access_code : maskedCode}
                </code>
                <Button
                  variant="ghost"
                  size="sm"
                  leadingIcon={
                    showCode ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )
                  }
                  onClick={() => setShowCode((v) => !v)}
                >
                  {showCode ? 'Sembunyikan' : 'Tampilkan'}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  leadingIcon={<Copy className="h-4 w-4" />}
                  onClick={() =>
                    void handleCopy(
                      receipt.guest_access_code,
                      'Kode akses privat',
                    )
                  }
                >
                  Salin Kode
                </Button>
              </div>
            </div>

            <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-3">
              <p className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--text-secondary)]">
                <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Tautan Akses Privat</span>
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <p className="mono-ref min-w-0 flex-1 truncate rounded-[var(--radius-sm)] bg-[var(--slate-100)] px-3 py-2 text-[12px] text-[var(--text-secondary)]">
                  {showCode
                    ? privateLink
                    : `${origin || ''}/pengajuan/${receipt.application_id}#access=••••••••`}
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  leadingIcon={<Copy className="h-4 w-4" />}
                  onClick={() =>
                    void handleCopy(privateLink, 'Tautan akses privat')
                  }
                >
                  Salin Tautan
                </Button>
              </div>
            </div>
          </div>
        </div>

        {/* Navigation CTAs */}
        <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
          <Link
            href={`/pengajuan/${receipt.application_id}`}
            className="btn btn-primary min-h-[44px]"
          >
            <span>Lihat Detail Pengajuan</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          <Link href="/lacak" className="btn btn-secondary min-h-[44px]">
            <Search className="h-4 w-4" aria-hidden="true" />
            <span>Lacak Pengajuan</span>
          </Link>
          <Link href="/" className="btn btn-ghost min-h-[44px]">
            <Home className="h-4 w-4" aria-hidden="true" />
            <span>Beranda</span>
          </Link>
        </div>
      </Card>
    </div>
  );
}
