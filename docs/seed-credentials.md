# Kredensial Simulasi & Data Awal AlurRuang

> **Catatan Simulasi Ketat:** Dokumen ini adalah satu-satunya referensi kredensial uji, kode akses privat pemohon, dan token aktivasi awal. Tidak ada tombol pintasan login, pengalih peran (*role switcher*), atau kredensial uji yang ditampilkan pada antarmuka aplikasi.

## 1. Akun Petugas Awal (6 Aktif + 1 Menunggu Aktivasi)

Masuk melalui `/admin/login`.

| Peran | Nama Petugas | Email | Kata Sandi | Cakupan Penugasan |
|---|---|---|---|---|
| **Super Admin** | Raka Pradana | `superadmin@simulasi.alurruang.id` | `AlurRuang#Super2026` | Konfigurasi global, akun, unit, assignment, audit |
| **Admin Ditmawa** | Siti Rahmawati | `ditmawa@simulasi.alurruang.id` | `AlurRuang#Ditmawa2026` | Peninjau surat seluruh fasilitas umum (`UNIT-DITMAWA`) |
| **Admin LOGAS/ASUS (Koordinator)** | Budi Santoso | `logas.koordinator@simulasi.alurruang.id` | `AlurRuang#Logas2026` | Gedung Serba Guna & Gedung Auditorium (`can_create_public_buildings: true`) |
| **Admin LOGAS/ASUS (Petugas GSG)** | Dedi Kurniawan | `logas.gsg@simulasi.alurruang.id` | `AlurRuang#Gsg2026` | Hanya Gedung Serba Guna (`can_create_public_buildings: false`) |
| **Admin Kemahasiswaan FIF** | Nadia Kusuma | `fakultas.fif@simulasi.alurruang.id` | `AlurRuang#Fif2026` | Fakultas Informatika (`UNIT-FIF`) |
| **Admin Kemahasiswaan FEB** | Hendra Wijaya | `fakultas.feb@simulasi.alurruang.id` | `AlurRuang#Feb2026` | Fakultas Ekonomi dan Bisnis (`UNIT-FEB`) |
| **Admin LOGAS/ASUS (Menunggu Aktivasi)** | Fajar Nugroho | `logas.baru@simulasi.alurruang.id` | *(belum diatur — aktivasi dulu)* | Gedung Auditorium |

### Token Aktivasi Sekali Pakai

Buka halaman aktivasi akun petugas dengan tautan hash fragment berikut (hanya berlaku satu kali):

- **Path:** `/admin/aktivasi#token=9a4f7c2e1b8d6053c9e2a1f4b7d80562e3c1a9f0`
- **Token:** `9a4f7c2e1b8d6053c9e2a1f4b7d80562e3c1a9f0`

## 2. Kode Akses Privat Pemohon Awal (128-bit)

Gunakan di `/lacak` (modal verifikasi akses privat) atau langsung melalui tautan `/pengajuan/<id>#access=<kode>`.

| Referensi | ID | Jalur & Kondisi Awal | Kode Akses Privat |
|---|---|---|---|
| `AR-2026-0101` | `app-01` | Umum — Surat menunggu review Ditmawa (`Workshop Fotografi Jurnalistik`, pemohon `Citra Dewi`) | `a1b2c3d4e5f60718293a4b5c6d7e8f01` |
| `AR-2026-0102` | `app-02` | Umum — Surat perlu revisi | `a1b2c3d4e5f60718293a4b5c6d7e8f02` |
| `AR-2026-0103` | `app-03` | Umum — Surat disetujui, siap ajukan ke pengelola gedung | `a1b2c3d4e5f60718293a4b5c6d7e8f03` |
| `AR-2026-0104` | `app-04` | Umum — Surat disetujui & menunggu konfirmasi LOGAS (GSG) | `a1b2c3d4e5f60718293a4b5c6d7e8f04` |
| `AR-2026-0105` | `app-05` | Umum — Booking terkonfirmasi (Auditorium Utama) | `a1b2c3d4e5f60718293a4b5c6d7e8f05` |
| `AR-2026-0106` | `app-06` | Umum — Terkonfirmasi dengan permintaan pembatalan aktif | `a1b2c3d4e5f60718293a4b5c6d7e8f06` |
| `AR-2026-0107` | `app-07` | Umum — Surat ditolak Ditmawa (Ditutup) | `a1b2c3d4e5f60718293a4b5c6d7e8f07` |
| `AR-2026-0108` | `app-08` | Umum — Surat disetujui historis, booking ditolak LOGAS (Ditutup) | `a1b2c3d4e5f60718293a4b5c6d7e8f08` |
| `AR-2026-0109` | `app-09` | Umum — Terkonfirmasi tanggal lampau (Waktu peminjaman berakhir) | `a1b2c3d4e5f60718293a4b5c6d7e8f09` |
| `AR-2026-0201` | `app-gsg-a` | Konflik GSG (Event A) — Terkonfirmasi (jadwal tetap) | `b1c2d3e4f5061728394a5b6c7d8e9f01` |
| `AR-2026-0202` | `app-gsg-b` | Konflik GSG (Event B) — Fleksibel ruangan + penawaran alternatif aktif | `b1c2d3e4f5061728394a5b6c7d8e9f02` |
| `AR-2026-0203` | `app-gsg-c` | Konflik GSG (Event C) — Fleksibel waktu + penawaran kedaluwarsa | `b1c2d3e4f5061728394a5b6c7d8e9f03` |
| `AR-2026-0204` | `app-gsg-d` | Konflik GSG (Event D) — Kaku tanpa fleksibilitas (480 peserta) | `b1c2d3e4f5061728394a5b6c7d8e9f04` |
| `AR-2026-0205` | `app-gsg-e` | Konflik GSG (Event E) — Pra-submit tahap gedung (agregat anonim di LOGAS) | `b1c2d3e4f5061728394a5b6c7d8e9f05` |
| `AR-2026-0301` | `app-15` | Fakultas FIF — Menunggu persetujuan atomik satu tahap | `c1d2e3f405162738495a6b7c8d9e0f01` |
| `AR-2026-0302` | `app-16` | Fakultas FIF — Konflik Lab Multimedia FIF (fleksibel waktu) | `c1d2e3f405162738495a6b7c8d9e0f02` |
| `AR-2026-0303` | `app-17` | Fakultas FIF — Konflik Lab Multimedia FIF (fleksibel ruangan) | `c1d2e3f405162738495a6b7c8d9e0f03` |
| `AR-2026-0304` | `app-18` | Fakultas FEB — Booking terkonfirmasi (isolasi lintas fakultas) | `c1d2e3f405162738495a6b7c8d9e0f04` |
| `AR-2026-0401` | `app-19` | Pasangan duplikat tracking #1 (`Andi Pratama` / `Rapat Koordinasi Tahunan`) | `d1e2f30415263748596a7b8c9d0e1f01` |
| `AR-2026-0402` | `app-20` | Pasangan duplikat tracking #2 (`Andi Pratama` / `Rapat Koordinasi Tahunan`) | `d1e2f30415263748596a7b8c9d0e1f02` |
| `AR-2026-0403` | `app-21` | Umum — Surat disetujui, booking perlu revisi operasional LOGAS (`REVISION_REQUIRED`) | `d1e2f30415263748596a7b8c9d0e1f03` |
| `AR-2026-0404` | `app-22` | Umum — Booking dibatalkan (`CANCELLED`) dengan pembatalan disetujui (`APPROVED`) | `d1e2f30415263748596a7b8c9d0e1f04` |
| `AR-2026-0405` | `app-23` | Fakultas FIF — Booking terkonfirmasi dengan permintaan pembatalan ditolak (`DENIED`) | `d1e2f30415263748596a7b8c9d0e1f05` |

## 3. Programmatic QA & Fault Injection Hooks (DevTools Console)

Untuk reset dataset lokal dan simulasi gangguan non-organik tanpa kontrol UI, gunakan handle `window.__alurRuangQA` di DevTools console:

```js
await window.__alurRuangQA.resetSeed();
window.__alurRuangQA.setFault('submit_timeout');      // atau 'optimizer_unknown' | 'optimizer_failed' | 'service_unavailable'
window.__alurRuangQA.clearFaults();
window.__alurRuangQA.setEmptyCatalog(true);
```
