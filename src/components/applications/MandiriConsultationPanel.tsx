'use client';

// Consultation & information request pathway for independent students (FR-02).
// Explicitly blocks official facility booking submission and records consultation interest
// separately in local simulation storage without entering DKKA/ASUS queues.

import * as React from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  Send,
} from 'lucide-react';
import { api, isApiError, type PublicFacilityItem } from '@/lib/api';
import type { ConsultationInquiry } from '@/types/domain';
import { useToast } from '@/components/overlays/ToastContext';
import {
  AlertBanner,
  Button,
  Card,
  Select,
  Textarea,
  TextInput,
  ToneBadge,
} from '@/components/ui';

export interface MandiriConsultationPanelProps {
  facilities: PublicFacilityItem[];
  initialRoomId?: string;
  initialFullName?: string;
  initialIdentityNumber?: string;
  initialEmail?: string;
  onSwitchToOrganization: () => void;
}

export function MandiriConsultationPanel({
  facilities,
  initialRoomId = '',
  initialFullName = '',
  initialIdentityNumber = '',
  initialEmail = '',
  onSwitchToOrganization,
}: MandiriConsultationPanelProps) {
  const { toast } = useToast();

  const [applicantName, setApplicantName] = React.useState(initialFullName);
  const [identityNumber, setIdentityNumber] = React.useState(
    initialIdentityNumber,
  );
  const [email, setEmail] = React.useState(initialEmail);
  const [preferredRoomId, setPreferredRoomId] = React.useState(initialRoomId);
  const [topic, setTopic] = React.useState(
    'Konsultasi ketentuan peminjaman mahasiswa mandiri',
  );
  const [notes, setNotes] = React.useState('');
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [submittedInquiry, setSubmittedInquiry] =
    React.useState<ConsultationInquiry | null>(null);

  React.useEffect(() => {
    if (initialFullName && !applicantName) setApplicantName(initialFullName);
    if (initialIdentityNumber && !identityNumber) {
      setIdentityNumber(initialIdentityNumber);
    }
    if (initialEmail && !email) setEmail(initialEmail);
    if (initialRoomId && !preferredRoomId) setPreferredRoomId(initialRoomId);
  }, [
    initialFullName,
    initialIdentityNumber,
    initialEmail,
    initialRoomId,
    applicantName,
    identityNumber,
    email,
    preferredRoomId,
  ]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setErrors({});
    setSubmitError(null);

    try {
      const res = await api.public.submitConsultationInquiry({
        applicant_name: applicantName,
        identity_number: identityNumber,
        email,
        preferred_room_id: preferredRoomId || undefined,
        topic,
        notes,
      });
      setSubmittedInquiry(res);
      toast({
        tone: 'info',
        title: 'Permintaan informasi tercatat',
        message: `Referensi ${res.reference}. Ini bukan pengajuan booking resmi.`,
      });
    } catch (err: unknown) {
      if (isApiError(err)) {
        if (err.field_errors) setErrors(err.field_errors);
        setSubmitError(err.message);
      } else {
        setSubmitError(
          'Permintaan informasi belum dapat dicatat. Silakan periksa isian Anda.',
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card padding="lg" elevated className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1.5">
            <h2 className="heading-3 text-[var(--text-primary)]">
              Jalur Konsultasi Mahasiswa Mandiri
            </h2>
            <p className="text-[14px] leading-[22px] text-[var(--text-secondary)]">
              Mahasiswa tanpa afiliasi UKM, Himpunan/Ormawa, maupun sponsor
              fakultas belum dapat mengajukan booking fasilitas resmi secara
              mandiri melalui formulir peminjaman.
            </p>
          </div>
          <ToneBadge
            tone="warning"
            icon="TriangleAlert"
            label="Hak peminjaman: belum terverifikasi"
          />
        </div>

        <AlertBanner
          tone="warning"
          title="Hubungi unit pengelola fasilitas/ASUS untuk memverifikasi ketentuan pemohon mandiri."
          description="Kelayakan peminjaman perorangan, sponsor unit yang disyaratkan, dan kelengkapan administrasi harus dikonfirmasi terlebih dahulu dengan ASUS/logistik. Pengisian informasi di bawah ini berstatus Permintaan informasi dan tidak menghasilkan booking atau antrean ACC DKKA."
        />

        <div className="grid grid-cols-1 gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-4 text-[13px] leading-[20px] text-[var(--text-secondary)] sm:grid-cols-3">
          <div className="space-y-1">
            <p className="m-0 font-semibold text-[var(--text-primary)]">
              1. Periksa ketersediaan jadwal
            </p>
            <p className="m-0">
              Gunakan Katalog &amp; Kalender untuk melihat estimasi jam terbuka
              tanpa mengunci slot.
            </p>
          </div>
          <div className="space-y-1">
            <p className="m-0 font-semibold text-[var(--text-primary)]">
              2. Konsultasikan jalur ke ASUS
            </p>
            <p className="m-0">
              Konfirmasi apakah kegiatan membutuhkan rekomendasi unit atau
              himpunan penanggung jawab.
            </p>
          </div>
          <div className="space-y-1">
            <p className="m-0 font-semibold text-[var(--text-primary)]">
              3. Ajukan bila sudah berafiliasi
            </p>
            <p className="m-0">
              Setelah syarat dan unit penanggung jawab terkonfirmasi, ajukan
              melalui jalur UKM/Ormawa atau Fakultas.
            </p>
          </div>
        </div>
      </Card>

      {submittedInquiry ? (
        <Card padding="lg" elevated className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <CheckCircle2
                className="h-5 w-5 text-[var(--info-fg)]"
                aria-hidden="true"
              />
              <h3 className="heading-4 text-[var(--text-primary)]">
                Permintaan Informasi Terkirim — Bukan Pengajuan Booking
              </h3>
            </div>
            <ToneBadge tone="info" icon="Info" label="Permintaan informasi" />
          </div>

          <p className="text-[14px] leading-[22px] text-[var(--text-secondary)]">
            Referensi konsultasi:{' '}
            <code className="mono-ref font-semibold text-[var(--text-primary)]">
              {submittedInquiry.reference}
            </code>
            . Catatan minat ini tidak masuk ke antrean ACC DKKA/Ditmawa dan
            tidak memesan slot ruangan apa pun.
          </p>

          <div className="flex flex-wrap gap-3">
            <Link href="/fasilitas" className="btn btn-primary min-h-[44px]">
              <Building2 className="h-4 w-4" aria-hidden="true" />
              <span>Kembali ke Katalog Fasilitas</span>
            </Link>
            <Button
              variant="secondary"
              onClick={() => {
                setSubmittedInquiry(null);
                setNotes('');
              }}
            >
              Catat Pertanyaan Lain
            </Button>
          </div>
        </Card>
      ) : (
        <Card padding="lg" elevated>
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
              <div className="space-y-0.5">
                <h3 className="heading-4 text-[var(--text-primary)]">
                  Formulir Minat Konsultasi — Permintaan Informasi
                </h3>
                <p className="text-[13px] text-[var(--text-secondary)]">
                  Sampaikan pertanyaan atau kebutuhan Anda kepada pengelola
                  fasilitas/ASUS (bukan formulir peminjaman ruangan).
                </p>
              </div>
              <ToneBadge tone="neutral" icon="HelpCircle" label="Layanan Informasi" />
            </div>

            {submitError ? (
              <AlertBanner
                tone="danger"
                title="Permintaan informasi belum lengkap"
                description={submitError}
              />
            ) : null}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <TextInput
                id="mandiri-name"
                label="Nama Lengkap"
                required
                value={applicantName}
                onChange={(e) => setApplicantName(e.target.value)}
                placeholder="Nama lengkap mahasiswa"
                error={errors.applicant_name}
              />
              <TextInput
                id="mandiri-nim"
                label="NIM (Opsional)"
                value={identityNumber}
                onChange={(e) => setIdentityNumber(e.target.value)}
                placeholder="Contoh: 1301220101"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <TextInput
                id="mandiri-email"
                label="Alamat Email Aktif"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@kampus.ac.id"
                error={errors.email}
              />
              <Select
                id="mandiri-room"
                label="Ruangan yang Diminati (Opsional)"
                value={preferredRoomId}
                placeholder="Pilih ruangan referensi"
                onChange={(e) => setPreferredRoomId(e.target.value)}
                options={facilities.map((f) => ({
                  value: f.id,
                  label: `${f.name} · ${f.building.name}`,
                }))}
              />
            </div>

            <TextInput
              id="mandiri-topic"
              label="Topik Konsultasi"
              required
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              error={errors.topic}
            />

            <Textarea
              id="mandiri-notes"
              label="Ringkasan Kebutuhan / Pertanyaan untuk ASUS"
              required
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Jelaskan rencana kegiatan dan ketentuan apa yang ingin ditanyakan ke pengelola fasilitas/ASUS…"
              maxLength={800}
              showCount
              error={errors.notes}
            />

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
              <Button
                type="button"
                variant="ghost"
                leadingIcon={<ArrowLeft className="h-4 w-4" />}
                onClick={onSwitchToOrganization}
              >
                Saya Punya Afiliasi UKM / Ormawa
              </Button>
              <Button
                type="submit"
                variant="primary"
                pending={submitting}
                pendingLabel="Mengirim permintaan informasi…"
                leadingIcon={<Send className="h-4 w-4" />}
              >
                Kirim Permintaan Informasi
              </Button>
            </div>
          </form>
        </Card>
      )}
    </div>
  );
}
