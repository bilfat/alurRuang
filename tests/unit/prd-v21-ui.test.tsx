import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ClientBootstrap } from '@/components/overlays/ClientBootstrap';
import { BookingWizard } from '@/components/applications/BookingWizard';
import { TrackingLookup } from '@/components/applications/TrackingLookup';
import { FacilityCard } from '@/components/facilities/FacilityCard';
import { PublicFooter } from '@/components/shell/PublicFooter';
import { api } from '@/lib/api';
import { getDbSnapshot, resetDbToSeed } from '@/lib/engine/db';

const mockPush = vi.fn();
const mockReplace = vi.fn();
let mockPathname = '/pengajuan/baru';
let mockSearchParams = new URLSearchParams();

const mockRouter = {
  push: mockPush,
  replace: mockReplace,
  back: vi.fn(),
  refresh: vi.fn(),
};

vi.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
  usePathname: () => mockPathname,
  useSearchParams: () => mockSearchParams,
  useParams: () => ({}),
}));

beforeEach(async () => {
  mockPush.mockReset();
  mockReplace.mockReset();
  mockPathname = '/pengajuan/baru';
  mockSearchParams = new URLSearchParams();
  resetDbToSeed();
  await api.auth.logoutStudentDemo();
});

afterEach(async () => {
  await api.auth.logoutStudentDemo();
  cleanup();
});

describe('PRD v2.1 UI & Copy Compliance (Clean Production UI)', () => {
  it('FR-01: renders clean PublicFooter without simulation or demo disclaimers', () => {
    render(<PublicFooter />);
    expect(screen.getByText('Portal Terpadu Kampus · WIB')).toBeInTheDocument();
    expect(screen.queryByText(/simulasi/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/mode demo/i)).not.toBeInTheDocument();
  });

  it('locks BookingWizard behind frosted-glass login gate when no student session is active', async () => {
    render(
      <ClientBootstrap>
        <BookingWizard />
      </ClientBootstrap>,
    );

    expect(
      await screen.findByRole('heading', {
        name: /Wajib Login untuk Mengajukan Peminjaman/i,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /Masuk Sekarang/i }),
    ).toHaveAttribute('href', '/admin/login?next=/pengajuan/baru');
  });

  it('allows typing search inside SearchableSelect for Ruangan / Fasilitas in BookingWizard', async () => {
    await api.auth.loginStudentDemo('student-sim-ukm');
    render(
      <ClientBootstrap>
        <BookingWizard />
      </ClientBootstrap>,
    );

    const roomCombobox = await screen.findByRole('combobox', {
      name: /Ruangan \/ Fasilitas/i,
    });
    fireEvent.click(roomCombobox);

    const searchInput = await screen.findByRole('searchbox', {
      name: /Cari Ruangan \/ Fasilitas/i,
    });
    fireEvent.change(searchInput, { target: { value: 'Serba Guna' } });

    expect(
      await screen.findByRole('option', { name: /Aula Utama GSG/i }),
    ).toBeInTheDocument();
  });

  it('FR-02 / T05: switches BookingWizard to ASUS consultation flow when Mahasiswa Mandiri is chosen and submits information request separately', async () => {
    await api.auth.loginStudentDemo('student-sim-ukm');
    render(
      <ClientBootstrap>
        <BookingWizard />
      </ClientBootstrap>,
    );

    const mandiriBtn = await screen.findByRole('button', {
      name: /Mahasiswa Mandiri \(Tanpa Afiliasi Organisasi \/ Fakultas\)/i,
    });
    fireEvent.click(mandiriBtn);

    expect(
      await screen.findByRole('heading', {
        name: /Jalur Konsultasi Mahasiswa Mandiri/i,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /Hubungi unit pengelola fasilitas\/ASUS untuk memverifikasi ketentuan pemohon mandiri\./i,
      ),
    ).toBeInTheDocument();

    // Official booking submission button is NOT available
    expect(
      screen.queryByRole('button', { name: /Kirim Pengajuan/i }),
    ).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Nama Lengkap/i), {
      target: { value: 'Rafi Pratama' },
    });
    fireEvent.change(screen.getByLabelText(/Alamat Email Aktif/i), {
      target: { value: 'rafi.mandiri@kampus.ac.id' },
    });
    fireEvent.change(
      screen.getByLabelText(/Ringkasan Kebutuhan \/ Pertanyaan untuk ASUS/i),
      {
        target: {
          value:
            'Memohon informasi syarat peminjaman ruang untuk diskusi tugas akhir kelompok.',
        },
      },
    );

    const appsBefore = getDbSnapshot().applications.length;
    fireEvent.click(
      screen.getByRole('button', {
        name: /Kirim Permintaan Informasi/i,
      }),
    );

    expect(
      await screen.findByText(
        /Permintaan Informasi Terkirim — Bukan Pengajuan Booking/i,
      ),
    ).toBeInTheDocument();
    expect(getDbSnapshot().applications.length).toBe(appsBefore);
    expect(getDbSnapshot().consultationInquiries.length).toBe(1);
  });

  it('FR-04: renders real room photograph and clean "Tersedia pada slot" label on FacilityCard', async () => {
    const res = await api.public.listFacilities({ page: 1, page_size: 1 });
    const first = res.items[0]!;
    expect(first.photo_url).toBeTruthy();

    render(
      <ClientBootstrap>
        <FacilityCard
          facility={first}
          slotStatus={{
            state: 'AVAILABLE',
            date: '2026-12-20',
            startTime: '09:00',
            endTime: '11:00',
          }}
        />
      </ClientBootstrap>,
    );

    expect(screen.getByText(/Tersedia pada slot/i)).toBeInTheDocument();
    expect(screen.queryByText(/simulasi/i)).not.toBeInTheDocument();
    const img = screen.getByRole('img');
    expect(img.getAttribute('src')).toContain('/images/rooms/');
  });

  it('FR-10 M1: displays Riwayat Pengajuan automatically when student is logged in without requiring search', async () => {
    mockPathname = '/lacak';
    await api.auth.loginStudentDemo('student-sim-ukm');

    render(
      <ClientBootstrap>
        <TrackingLookup />
      </ClientBootstrap>,
    );

    expect(
      await screen.findByRole('heading', { name: /^Riwayat Pengajuan$/i }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(
        screen.getByText(/Workshop Fotografi Jurnalistik/i),
      ).toBeInTheDocument();
    });
    expect(screen.queryByLabelText(/Nama Pemohon/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/simulasi/i)).not.toBeInTheDocument();
  });
});
