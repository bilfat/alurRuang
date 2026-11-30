'use client';

// PRD Ref: M06; Design Ref: §12.2, §13
// Safe access recovery guidance for guest applicants and admin staff.

import * as React from 'react';
import Link from 'next/link';
import { BookOpen, HelpCircle, ShieldCheck } from 'lucide-react';
import { api } from '@/lib/api';
import { AlertBanner, Button, Skeleton } from '@/components/ui';
import {
  OverlayBody,
  OverlayFooter,
  OverlayHeader,
} from '../OverlayHost';
import type { AccessHelpModalProps, OverlayInjectedProps } from '../registry';

export function AccessHelpModal({
  mode,
  returnTo,
  close,
  replace,
  pending,
}: AccessHelpModalProps & OverlayInjectedProps) {
  const [configLoaded, setConfigLoaded] = React.useState(false);
  const [policyVersion, setPolicyVersion] = React.useState<string | null>(null);
  const [contactLabel, setContactLabel] = React.useState<string | null>(null);

  React.useEffect(() => {
    let active = true;
    api.public
      .getPublicConfig()
      .then((cfg) => {
        if (!active) return;
        setPolicyVersion(cfg.privacy_notice_version);
        setContactLabel(cfg.official_contact_label);
      })
      .catch(() => {
        // Non-fatal; fallback copy stays safe
      })
      .finally(() => {
        if (active) setConfigLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const isGuest = mode === 'guest';

  return (
    <>
      <OverlayHeader
        title={isGuest ? 'Bantuan akses pengajuan' : 'Bantuan akses petugas'}
        description={
          isGuest
            ? 'Panduan aman apabila kode akses privat hilang, tidak cocok, atau sudah dicabut.'
            : 'Panduan pemulihan akses akun untuk petugas pengelola fasilitas.'
        }
        icon={<HelpCircle className="h-5 w-5 text-[var(--primary)]" />}
        onClose={close}
        closeDisabled={pending}
      />

      <OverlayBody className="space-y-4">
        {isGuest ? (
          <div className="space-y-3 text-[14px] leading-[22px] text-[var(--text-primary)]">
            <p>
              Demi melindungi privasi data pemohon dan dokumen kegiatan, portal
              tidak menampilkan ulang kode akses privat secara otomatis di
              halaman publik.
            </p>
            <ol className="list-decimal space-y-2 pl-5 text-[var(--text-secondary)]">
              <li>
                Periksa kembali catatan kode akses privat yang ditampilkan
                setelah pengajuan berhasil dikirim.
              </li>
              <li>
                Apabila kode akses hilang atau tidak lagi berlaku, hubungi unit
                pemeriksa yang menangani tahap pengajuan Anda saat ini (Ditmawa
                pada tahap surat, Pengelola Gedung pada tahap booking umum, atau
                Kemahasiswaan Fakultas untuk ruangan fakultas).
              </li>
              <li>
                Siapkan nomor referensi pengajuan dan bukti identitas pemohon
                untuk verifikasi luring sebelum petugas menerbitkan ulang kode
                akses baru.
              </li>
            </ol>
          </div>
        ) : (
          <div className="space-y-3 text-[14px] leading-[22px] text-[var(--text-primary)]">
            <p>
              Akun petugas dikelola secara terpusat oleh Super Admin. Portal
              tidak menyediakan pendaftaran mandiri atau pemulihan kata sandi
              otomatis melalui formulir publik.
            </p>
            <ol className="list-decimal space-y-2 pl-5 text-[var(--text-secondary)]">
              <li>
                Pastikan alamat email yang dimasukkan sesuai dengan email
                terdaftar oleh Super Admin.
              </li>
              <li>
                Jika lupa kata sandi, belum menerima tautan aktivasi, atau akun
                terkunci, hubungi Super Admin pengelola sistem untuk penerbitan
                tautan aktivasi atau reset sekali pakai.
              </li>
              <li>
                Apabila peran atau penugasan unit Anda baru diubah, sesi lama
                otomatis berakhir dan Anda perlu login ulang.
              </li>
            </ol>
          </div>
        )}

        {!configLoaded ? (
          <Skeleton className="h-16 w-full" />
        ) : (
          <AlertBanner
            tone="info"
            title="Saluran dukungan layanan"
            description={
              <div className="space-y-1">
                {contactLabel ? (
                  <p className="font-medium text-[var(--text-primary)]">
                    {contactLabel}
                  </p>
                ) : null}
                <p>
                  Verifikasi dan penerbitan ulang kode akses dilakukan langsung
                  melalui petugas berwenang sesuai prosedur internal unit
                  pengelola terkait.
                </p>
                {policyVersion ? (
                  <p className="text-[12px] font-medium">
                    Versi kebijakan privasi aktif: {policyVersion}
                  </p>
                ) : null}
              </div>
            }
          />
        )}

        <div className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--slate-50)] p-3 text-[13px] text-[var(--text-secondary)]">
          <ShieldCheck
            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]"
            aria-hidden="true"
          />
          <span>
            Sistem tidak pernah mengirim atau menampilkan kode rahasia melalui
            tautan publik yang tidak terverifikasi.
          </span>
        </div>
      </OverlayBody>

      <OverlayFooter>
        {returnTo ? (
          <Button
            variant="secondary"
            onClick={() => replace(returnTo.type, returnTo.props)}
          >
            Kembali
          </Button>
        ) : null}
        <Link
          href="/panduan"
          onClick={close}
          className="btn btn-secondary min-h-[44px] px-4 py-2.5 text-[14px]"
        >
          <BookOpen className="h-4 w-4" aria-hidden="true" />
          <span>Buka Panduan</span>
        </Link>
        <Button variant="primary" onClick={close}>
          Tutup
        </Button>
      </OverlayFooter>
    </>
  );
}
