import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { ClientBootstrap } from '@/components/overlays/ClientBootstrap';
import { AdminSessionProvider } from '@/components/shell/AdminSessionContext';
import SuperAdminOverviewPage from '@/app/admin/(protected)/super/page';
import SuperAdminAccountsPage from '@/app/admin/(protected)/super/akun/page';
import SuperAdminUnitsPage from '@/app/admin/(protected)/super/unit/page';
import SuperAdminAssignmentPage from '@/app/admin/(protected)/super/assignment/page';
import SuperAdminConfigPage from '@/app/admin/(protected)/super/konfigurasi/page';
import SuperAdminAuditPage from '@/app/admin/(protected)/super/audit/page';
import SuperAdminFacilitiesPage from '@/app/admin/(protected)/super/fasilitas/page';
import { api, isApiError } from '@/lib/api';
import { resetDbToSeed } from '@/lib/engine/db';
import { SEED_CREDENTIALS } from '@/lib/engine/seed';

const mockPush = vi.fn();
const mockReplace = vi.fn();
let mockPathname = '/admin/super';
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

async function loginAsSuperAdmin() {
  await api.auth.login({
    email: SEED_CREDENTIALS.superAdmin.email,
    password: SEED_CREDENTIALS.superAdmin.password,
  });
}

function renderSuperPage(ui: React.ReactElement) {
  return render(
    <ClientBootstrap>
      <AdminSessionProvider>{ui}</AdminSessionProvider>
    </ClientBootstrap>,
  );
}

beforeEach(async () => {
  mockPush.mockReset();
  mockReplace.mockReset();
  mockPathname = '/admin/super';
  mockSearchParams = new URLSearchParams();
  resetDbToSeed();
  await loginAsSuperAdmin();
});

afterEach(() => {
  cleanup();
});

function clickRadixTab(tab: HTMLElement) {
  fireEvent.mouseDown(tab, { button: 0, ctrlKey: false });
  fireEvent.click(tab);
}

describe('S01 / S02 / M26 / M17: Super Admin Accounts & Last-Admin Protection', () => {
  it('renders S01 overview KPIs and recent redacted audit logs without operational approvals', async () => {
    mockPathname = '/admin/super';
    renderSuperPage(<SuperAdminOverviewPage />);

    expect(
      await screen.findByRole('heading', {
        name: /Overview Tata Kelola Sistem/i,
      }),
    ).toBeInTheDocument();

    expect(await screen.findByText(/Unit Aktif/i)).toBeInTheDocument();
    expect(screen.getByText(/Akun Aktif/i)).toBeInTheDocument();
    expect(screen.getByText(/Gedung \/ Ruangan Aktif/i)).toBeInTheDocument();
    expect(screen.getByText(/Assignment Perlu Perhatian/i)).toBeInTheDocument();
    expect(
      await screen.findByText(/1 gedung aktif belum memiliki petugas pengelola/i),
    ).toBeInTheDocument();

    const bodyText = document.body.textContent ?? '';
    expect(bodyText).not.toMatch(/\b(S0[1-7]|M26|M3[4-7])\b/);
  });

  it('creates an account in M26 showing once-only /admin/aktivasi#token=... link without plaintext password', async () => {
    mockPathname = '/admin/super/akun';
    renderSuperPage(<SuperAdminAccountsPage />);

    expect((await screen.findAllByText('Raka Pradana')).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: /Buat Akun/i }));

    const dialog = await screen.findByRole('dialog');
    fireEvent.change(
      within(dialog).getByLabelText(/Nama lengkap petugas/i),
      { target: { value: 'Dewi Anggraini' } },
    );
    fireEvent.change(
      within(dialog).getByLabelText(/Email resmi/i),
      { target: { value: 'dewi.logas@simulasi.alurruang.id' } },
    );

    fireEvent.click(
      within(dialog).getByRole('button', { name: /Buat Akun & Link Aktivasi/i }),
    );

    const codeEl = await within(dialog).findByTestId('activation-link-code');
    expect(codeEl.textContent).toMatch(/^\/admin\/aktivasi#token=[a-f0-9]+$/i);

    const dialogText = dialog.textContent ?? '';
    expect(dialogText).toMatch(/Hanya ditampilkan satu kali/i);
    expect(dialogText).not.toMatch(/password.*:/i);
  });

  it('enforces 409 last-admin protection on last Super Admin and last active unit admin (S02 / M17)', async () => {
    // 1. UI guard in M17 when attempting to deactivate the last active Super Admin
    mockPathname = '/admin/super/akun';
    renderSuperPage(<SuperAdminAccountsPage />);

    expect((await screen.findAllByText('Raka Pradana')).length).toBeGreaterThan(0);
    const deactivateButtons = screen.getAllByRole('button', {
      name: /Nonaktifkan/i,
    });
    // First active row is Raka Pradana (acc-super-1)
    fireEvent.click(deactivateButtons[0]!);

    const modal = await screen.findByRole('dialog');
    expect(
      within(modal).getByText(/Tidak dapat melanjutkan karena ketergantungan aktif/i),
    ).toBeInTheDocument();
    expect(
      within(modal).getByText(/Super Admin aktif terakhir/i),
    ).toBeInTheDocument();
    expect(
      within(modal).getByRole('button', { name: /Nonaktifkan Akun/i }),
    ).toBeDisabled();

    // 2. Direct API 409 guard check for last Super Admin and last unit admin (DITMAWA)
    let superErr: unknown;
    try {
      await api.super.deactivateAccount('acc-super-1', {
        expected_version: 1,
        reason: 'Pengujian perlindungan Super Admin terakhir',
      });
    } catch (err) {
      superErr = err;
    }
    expect(isApiError(superErr)).toBe(true);
    if (isApiError(superErr)) {
      expect(superErr.status).toBe(409);
      expect(superErr.code).toBe('LAST_SUPER_ADMIN');
    }

    let unitErr: unknown;
    try {
      await api.super.deactivateAccount('acc-ditmawa-1', {
        expected_version: 1,
        reason: 'Pengujian perlindungan admin unit terakhir',
      });
    } catch (err) {
      unitErr = err;
    }
    expect(isApiError(unitErr)).toBe(true);
    if (isApiError(unitErr)) {
      expect(unitErr.status).toBe(409);
      expect(unitErr.code).toBe('LAST_UNIT_ADMIN');
    }
  });
});

describe('S03 / S04 / S07: Units, Orphan Building Assignment & Global Directory', () => {
  it('renders S03 units tabs and switches between Unit Pusat and Fakultas', async () => {
    mockPathname = '/admin/super/unit';
    renderSuperPage(<SuperAdminUnitsPage />);

    expect(
      (await screen.findAllByText(/Direktorat Kemahasiswaan \(Ditmawa\)/i)).length,
    ).toBeGreaterThan(0);

    clickRadixTab(screen.getByRole('tab', { name: /Fakultas/i }));
    expect(
      (await screen.findAllByText(/Fakultas Informatika/i)).length,
    ).toBeGreaterThan(0);
  });

  it('shows Gedung Serbaguna Barat in S04 orphan tab and assigns a LOGAS admin via M35', async () => {
    mockPathname = '/admin/super/assignment';
    mockSearchParams = new URLSearchParams('tab=orphan');
    renderSuperPage(<SuperAdminAssignmentPage />);

    expect(
      await screen.findByText('Gedung Serbaguna Barat'),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: /Tugaskan Pengelola/i }),
    );

    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText(/Gedung Serbaguna Barat \(GSB\)/i),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(/Izinkan membuat gedung fasilitas umum baru/i),
    ).toBeInTheDocument();

    fireEvent.click(
      within(dialog).getByRole('button', { name: /Simpan Assignment/i }),
    );

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    expect(
      await screen.findByText(/Semua gedung aktif telah memiliki pengelola/i),
    ).toBeInTheDocument();
  });

  it('highlights Gedung Serbaguna Barat in S07 read-only directory and opens M28 preview', async () => {
    mockPathname = '/admin/super/fasilitas';
    renderSuperPage(<SuperAdminFacilitiesPage />);

    expect(
      (await screen.findAllByText('Gedung Serbaguna Barat')).length,
    ).toBeGreaterThan(0);
    expect(screen.getAllByText(/Belum ada pengelola/i).length).toBeGreaterThan(0);

    fireEvent.click(
      screen.getByRole('button', { name: 'Gedung Serbaguna Barat' }),
    );

    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText(/Mode pratinjau hanya baca/i),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole('link', { name: /Kelola Assignment/i }),
    ).toHaveAttribute('href', '/admin/super/assignment?tab=orphan');
  });
});

describe('S05 / S06 / M37: Strictly Read-Only Mode Demo & Redacted Audit Log', () => {
  it('renders S05 Mode Demo strictly read-only and previews policy diffs via M31', async () => {
    mockPathname = '/admin/super/konfigurasi';
    renderSuperPage(<SuperAdminConfigPage />);

    expect(
      await screen.findByText(/Katalog Fasilitas Ruangan/i),
    ).toBeInTheDocument();

    clickRadixTab(screen.getByRole('tab', { name: /Policy Global/i }));
    const bufferInput = await screen.findByLabelText(/Jeda antar kegiatan/i);
    fireEvent.change(bufferInput, { target: { value: '15' } });
    fireEvent.click(
      screen.getByRole('button', { name: /Tinjau & Simpan Kebijakan/i }),
    );

    const diffDialog = await screen.findByRole('dialog');
    expect(
      within(diffDialog).getByText(/Konfirmasi Perubahan Kebijakan Global/i),
    ).toBeInTheDocument();
    expect(within(diffDialog).getByText(/15 menit/i)).toBeInTheDocument();
    expect(
      within(diffDialog).getByText(/Booking yang sudah berstatus terkonfirmasi tidak berubah/i),
    ).toBeInTheDocument();
    fireEvent.click(within(diffDialog).getByRole('button', { name: /Batal/i }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    clickRadixTab(screen.getByRole('tab', { name: /Status Layanan/i }));

    expect(
      await screen.findByText(/Informasi Lingkungan Layanan \(Hanya Baca\)/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/Asia\/Jakarta \(WIB\)/i)).toBeInTheDocument();

    expect(
      screen.queryByRole('button', {
        name: /reset|fault|gangguan|login|seed/i,
      }),
    ).toBeNull();
  });

  it('renders S06 audit log table and opens strictly read-only redacted M37 modal', async () => {
    mockPathname = '/admin/super/audit';
    renderSuperPage(<SuperAdminAuditPage />);

    const appConfirmCells = await screen.findAllByText('APPLICATION_CONFIRM');
    const row = appConfirmCells
      .map((el) => el.closest('tr'))
      .find((tr): tr is HTMLTableRowElement => tr !== null);
    expect(row).toBeDefined();
    fireEvent.click(within(row!).getByRole('button', { name: /Detail/i }));

    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText(/Detail Entri Audit Log/i),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(/Catatan audit bersifat hanya baca dan tereduksi/i),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(/CORR-SEED-0001/i),
    ).toBeInTheDocument();

    expect(
      within(dialog).queryByRole('button', { name: /Hapus|Ubah|Edit|Simpan/i }),
    ).toBeNull();
  });

  it('rejects generateActivationToken self-reset and last-admin reset with 409', async () => {
    const me = await api.auth.getMe();

    // Self-reset must reject 409 without invalidating current session
    await expect(
      api.super.generateActivationToken(me.data.id),
    ).rejects.toMatchObject({
      status: 409,
      code: 'SELF_ACTIVATION_RESET_FORBIDDEN',
    });
    const stillMe = await api.auth.getMe();
    expect(stillMe.data.id).toBe(me.data.id);

    // Last active unit admin reset must reject 409 LAST_UNIT_ADMIN
    const accounts = await api.super.listAccounts({ page: 1, page_size: 50 });
    const fifAdmin = accounts.items.find(
      (a) => a.role === 'FACULTY' && a.assignment.unit_ids.includes('unit-fif'),
    )!;
    expect(fifAdmin).toBeDefined();

    await expect(
      api.super.generateActivationToken(fifAdmin.id),
    ).rejects.toMatchObject({
      status: 409,
      code: 'LAST_UNIT_ADMIN',
    });
  });
});
