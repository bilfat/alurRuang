# Product Requirements Document (PRD)

## AlurRuang — Sistem Tata Kelola Pengajuan & Penjadwalan Fasilitas Kampus

**Versi:** 2.2 (Sinkronisasi Alur & Implementasi Sistem Terkini)  
**Tanggal:** 30 November 2026  
**Tim:** Si Gogo Power Ranger  
**Status:** Dokumen acuan produk & handoff prototipe frontend aktif (STACK 2026)  
**Basis Kode:** Workspace `alurRuang` (Next.js 15 App Router, basis commit `836e63b` + seluruh pembaruan prototipe M1 terkini)

> **Keputusan Arsitektur & Produk:** AlurRuang versi prototipe lomba (M1) beroperasi penuh sebagai **aplikasi web frontend stateful lokal** tanpa backend/database eksternal, namun mengeksekusi seluruh aturan bisnis, mesin status, isolasi peran, deteksi konflik, optimasi jadwal lokal, dan penyimpanan dokumen secara utuh di sisi peramban (`localStorage` v2 + `BroadcastChannel` + `IndexedDB`). Antarmuka dirancang bersih dan siap pakai layaknya portal operasional kampus tanpa label mentah *"simulasi"* atau *"demo"* pada layar presentasi, sementara seluruh batasan prototipe lokal (non-sinkron lintas perangkat, data katalog lokal dari referensi LOGAS/TERRAS, dan belum terintegrasi SSO resmi) didokumentasikan secara jujur pada dokumen ini dan untuk klarifikasi juri/mitra.

---

## 1. Ringkasan Eksekutif & Kondisi Sistem Terkini

AlurRuang membantu pemohon (UKM, Ormawa/Himpunan, unit kampus, dan mahasiswa mandiri) memahami prosedur peminjaman fasilitas secara transparan sekaligus membantu petugas (DKKA/Ditmawa, ASUS/LOGAS, Admin Fakultas, dan Super Admin) melihat potensi benturan jadwal **sebelum** slot dikunci secara final.

Sistem memisahkan secara tegas antara **pengesahan surat kegiatan** dan **konfirmasi alokasi ruangan** pada jalur fasilitas umum, serta menyediakan **jalur satu tahap atomik** khusus ruangan milik fakultas. Persetujuan surat dari DKKA/Ditmawa tidak pernah secara otomatis menjamin ketersediaan ruangan.

### Perbandingan Kondisi Audit Awal vs. Implementasi Sistem Saat Ini

| Aspek | Kondisi Audit Awal (PRD v2.1) | Implementasi Sistem Saat Ini (PRD v2.2) |
|---|---|---|
| **Kualitas kode & pengujian** | 126 tes dari 13 file lulus. | **142 tes dari 16 file lulus** (`vitest`), `tsc --noEmit`, `eslint .`, dan `next build` (48 rute) lulus bersih tanpa error. |
| **Pemisahan keputusan 2 tahap & 1 tahap** | Sudah terpisah di state machine, perlu penguatan validasi revisi & copy. | Terimplementasi penuh: **2 tahap (`PUBLIC_TWO_STAGE`)** untuk fasilitas umum (DKKA → LOGAS/ASUS) dan **1 tahap atomik (`FACULTY_ONE_STAGE`)** untuk fasilitas fakultas (Admin Fakultas FIF/FEB). |
| **Katalog ruangan & foto** | Data sintetis terbatas tanpa foto ruangan kampus. | **19 gedung aktif** dan **51 ruangan** (50 aktif/bookable, 1 nonaktif uji), mencakup **42 ruangan** yang diimpor ke dataset lokal dari referensi direktori publik `https://logas.id/booking/` lengkap dengan **42 foto ruangan lokal** (`/images/rooms/*`) dan foto hero kampus (`/images/tel-u-hero.jpg`). Nol panggilan API eksternal saat runtime. |
| **Jalur mahasiswa mandiri** | `MAHASISWA` masih bisa mengisi pengajuan tanpa afiliasi. | Kategori eksplisit **`MAHASISWA_MANDIRI`** otomatis mengalihkan ke **Jalur Konsultasi Mahasiswa Mandiri** (`MandiriConsultationPanel`), diblokir dari pembuatan booking resmi di UI maupun engine (`422`), dan hanya mencatat **Permintaan Informasi** (`INFO-2026-...`) terpisah di `consultationInquiries`. |
| **Autentikasi & akses peran** | Dropdown simulasi terpisah di navbar publik dan login khusus petugas. | **Navbar publik bersih** (tanpa dropdown akun): hanya tombol **`Masuk`** (atau chip nama mahasiswa + tombol **`Keluar`** saat sesi mahasiswa aktif) dan CTA **`Ajukan Peminjaman`**. Seluruh pilihan akun cepat disatukan di halaman login terpadu (`/admin/login`) dalam dua grup: **Pemohon & Mahasiswa** dan **Petugas & Pengelola**. |
| **Validasi versi saat konfirmasi** | Belum memeriksa kecocokan revisi surat yang disahkan. | Engine memeriksa **`letter_approved_revision_id === active_revision_id`** bersamaan dengan `expected_version`, status surat, bentrok slot, dan kewenangan operator. Ketidakcocokan ditolak dengan `409 REVISION_MISMATCH`. |
| **Penjadwalan ulang & pemulihan** | Perlu penegasan dampak surat/dokumen yang netral. | `computeRecoveryImpact` menganalisis dampak persetujuan (`KEEP`, `REVALIDATE_LETTER`, `RESET_LETTER_AND_BOOKING`, `REROUTE_OWNER`) dan dokumen (`KEEP`, `REVIEW`, `REPLACE`) dengan status netral **perlu peninjauan dokumen**, membuat revisi baru tanpa menyalin ACC lama otomatis. |
| **Optimizer jadwal konflik** | Perlu pelurusan bahasa agar tidak mengklaim solver server/OR-Tools. | Solver **TypeScript deterministik lokal** berbasis grid **30 menit WIB** (*lexicographic branch-and-bound*, maks. 40.000 node) dengan siklus job (`QUEUED → RUNNING → SUCCEEDED / NO_SOLUTION / FAILED / STALE`) dan penjelasan kriteria lokal yang jujur. |
| **Audit trail** | Belum menyertakan identitas revisi secara konsisten. | Setiap `AuditLogEntry` mencatat `actor_id`, `actor_role`, `action`, `timestamp`, `entity_ref`, **`revision_id`**, **`revision_number`**, `outcome`, `reason`, dan `redacted_diff`. |
| **Penyimpanan & performa** | `localStorage` + IndexedDB dengan simulasi latensi buatan. | `localStorage` (`alurruang:db:v1`, skema `v2`) + sinkronisasi antar-tab `BroadcastChannel` (`alurruang-sync`) + IndexedDB blob store; latensi buatan dihapus (`0ms`) sehingga katalog & navigasi berjalan instan. |

---

## 2. Batas Ruang Lingkup

### A. Cakupan Prototipe Aktif Saat Ini (M1 — Terimplementasi)

- **Portal Publik Terpadu:** Beranda, Katalog Fasilitas (filter gedung, tipe, kapasitas, fasilitas, cek slot tanggal/jam WIB, dan pratinjau cepat), Kalender Ketersediaan Anonim (harian/mingguan/bulanan tanpa membocorkan PII pemohon), Wizard Pengajuan 5 Tahap, Pelacakan Status & Akses Privat Tamu, Panduan Prosedur, dan Kebijakan Privasi.
- **Pemisahan Pemohon Organisasi vs. Mandiri:** Pemilihan jalur pemohon di awal wizard memisahkan **UKM / Ormawa / Unit Kampus** dari **Mahasiswa Mandiri (Tanpa Afiliasi Organisasi / Fakultas)**.
- **Dua Rute Persetujuan:**
  1. **Fasilitas Umum (`PUBLIC_TWO_STAGE`):** Pengesahan surat oleh DKKA/Ditmawa → penerusan berkas ke gedung oleh pemohon → konfirmasi slot oleh LOGAS/ASUS.
  2. **Fasilitas Fakultas (`FACULTY_ONE_STAGE`):** Peninjauan dan pengesahan surat + konfirmasi booking secara atomik oleh Admin Fakultas pemilik ruangan (FIF atau FEB).
- **Deteksi Konflik & Resolusi:** Pembedaan visual dan logika antara slot tersedia, risiko **konflik pending (`POTENTIAL`)**, dan slot terkunci (**`SLOT_UNAVAILABLE`** / **`CONFIRMED`** / **`ACTIVE_BLOCK`**). Dilengkapi ruang kerja konflik, optimizer deterministik lokal, pengiriman penawaran alternatif berbatas waktu WIB, dan pemulihan mandiri lintas ruangan/waktu/unit.
- **Tata Kelola Super Admin:** Manajemen akun petugas (termasuk pembuatan akun dengan tautan aktivasi sekali pakai `/admin/aktivasi#token=...` dan proteksi *last-admin*), manajemen unit & assignment gedung *orphan*, direktori fasilitas global (hanya baca), konfigurasi global & Status Layanan (hanya baca), dan log audit tereduksi.
- **Tampilan Siap Pakai:** Bebas tulisan hardcode *"simulasi"*, *"demo"*, atau *"prototipe"* pada komponen UI utama, dengan navbar publik yang bersih dan panel **Akses Cepat Akun** terpusat di `/admin/login`.

### B. Pengembangan Tahap Lanjutan Multi-Perangkat (M2 — Rencana Pasca-Prototipe)

- **Backend & Basis Data Bersama:** API server dan basis data relasional bersama (mis. PostgreSQL) agar aksi antar-perangkat/antar-browser tersinkron secara nyata.
- **Autentikasi & Otorisasi Server-Side:** Validasi sesi, peran, cakupan unit/gedung, dan kepemilikan dokumen di server pada setiap request, disertai *exclusion constraint* / transaksi atomik database untuk mencegah konfirmasi ganda paralel.
- **Integrasi SSO Resmi Telkom University:** Autentikasi mahasiswa melalui OIDC/OAuth 2.0 atau SAML resmi kampus setelah izin integrasi, `client_id`, redirect URI, dan kebijakan atribut disetujui pengelola identitas kampus.
- **Penyimpanan Dokumen Terlindungi:** Object storage server-side dengan signed URL dan kontrol akses berbasis peran.
- **Sinkronisasi Resmi LOGAS/TERRAS:** Integrasi jadwal resmi secara live hanya jika disetujui secara administratif dan teknis oleh pemilik sistem kampus.

### C. Hal yang Tidak Diklaim / Tidak Dikerjakan di M1

- Tidak mengotomatisasi keputusan ACC DKKA/Ditmawa maupun konfirmasi slot ASUS/LOGAS.
- Tidak menerapkan aturan otomatis *"siapa tercepat ke ASUS pasti mendapat ruangan"* (*first come first served*).
- Tidak mengklaim seluruh peminjaman selalu selesai dalam 14 hari (durasi 14 hari hanya konteks telaah proposal kegiatan, bukan SLA resmi seluruh peminjaman ruangan).
- Tidak mengklaim integrasi live/real-time dengan LOGAS/TERRAS, SSO resmi kampus, maupun penggunaan LLM/XGBoost/OR-Tools server-side.
- Tidak meminta unggahan dokumen sensitif asli atau data pribadi nyata pada sesi prototipe lokal.

---

## 3. Persona, Peran, dan Matriks Kewenangan Aktual

Seluruh akun akses cepat (3 akun mahasiswa dan 6 akun petugas aktif) kini dapat diakses terpusat melalui halaman **`/admin/login`** pada panel **Akses Cepat Akun**.

| Aktor / Peran | Akun Tersedia di Sistem | Kebutuhan Utama | Kewenangan & Batasan Aktual di Sistem |
|---|---|---|---|
| **Pengunjung Publik (`PUBLIC`)** | Tanpa login | Mencari ruangan, melihat ketersediaan kalender, membaca panduan, melacak pengajuan dengan nomor referensi atau kode akses privat. | Melihat katalog & kalender **anonim** (nol PII pemohon lain). Akses detail privat wajib melalui kode akses 128-bit atau sesi mahasiswa pemilik. |
| **Mahasiswa Berafiliasi (`UKM` / `ORMAWA`)** | • **Citra Dewi** (`UKM` — UKM Fotografi Lensa Kampus)<br>• **Bayu Pratama** (`ORMAWA` — Dewan Perwakilan Mahasiswa) | Melihat daftar *Pengajuan Saya* di `/lacak`, mengajukan peminjaman 5 tahap, meneruskan berkas pasca-ACC ke gedung, merespons penawaran alternatif, merevisi/memulihkan jadwal, mencetak ringkasan bukti. | Terisolasi penuh dari API admin (ditolak `401` bila mengakses aksi petugas). Identitas mahasiswa **tidak** otomatis memberi hak ACC surat atau konfirmasi slot. |
| **Mahasiswa Mandiri (`MAHASISWA_MANDIRI`)** | • **Rafi Pratama** (Mahasiswa Mandiri — Tanpa Afiliasi) | Mengetahui ketentuan peminjaman perorangan tanpa naungan UKM/Ormawa/Fakultas dan menghubungi unit pengelola. | Dialihkan ke **Jalur Konsultasi Mahasiswa Mandiri**. Tidak dapat mengirim booking resmi (`422` di engine). Hanya dapat mencatat **Permintaan Informasi** (`INFO-2026-...`) yang tidak masuk antrean DKKA/ASUS. |
| **Ditmawa / DKKA (`DITMAWA`)** | **Ditmawa** (Peninjau surat umum) | Meninjau kelengkapan administrasi & surat kegiatan untuk fasilitas umum (`PUBLIC_TWO_STAGE`). | Dapat `APPROVE`, `REQUEST_LETTER_REVISION`, `REJECT` surat, serta menerbitkan ulang kode akses tamu (`REISSUE_GUEST_ACCESS`). Kalender & Direktori Fasilitas bersifat **hanya baca**. **Tidak** dapat mengonfirmasi slot ruangan. |
| **LOGAS / ASUS (`LOGAS`)** | • **LOGAS / ASUS** (Koordinator semua gedung, `can_create_public_buildings: true`)<br>• **LOGAS (GSG)** (Pengelola khusus GSG, `can_create_public_buildings: false`) | Mengelola jadwal gedung umum, meninjau permintaan yang sudah diteruskan pasca-ACC, menyelesaikan bentrok slot, dan mengelola master gedung/ruangan. | **Isolasi pre-stage-2:** sebelum pemohon mengirim ke gedung (`NOT_SUBMITTED`), LOGAS hanya melihat hitungan agregat anonim tanpa PII. Berwenang `CONFIRM` (wajib lulus cek `letter_approved_revision_id`), `REQUEST_BOOKING_REVISION`, `REJECT`, `RUN_OPTIMIZER`, `CREATE_OFFER`, keputusan pembatalan atomik, kelola blokir/jadwal eksternal, dan aturan ruangan. |
| **Admin Fakultas (`FACULTY`)** | • **Admin Fakultas (FIF)** (Fakultas Informatika)<br>• **Admin Fakultas (FEB)** (Fakultas Ekonomi & Bisnis) | Meninjau dan memutuskan peminjaman ruangan internal fakultas secara 1 tahap serta mengelola jadwal kuliah/internal fakultas. | Cakupan **terisolasi ketat per unit fakultas** (FIF tidak melihat FEB dan sebaliknya, serta tidak melihat antrean fasilitas umum). Memutuskan surat & booking secara **atomik** (`APPROVE_FACULTY_ATOMIC`), memiliki kategori blokir `KULIAH`, dan tidak menampilkan artefak tahap-2 Ditmawa. |
| **Super Admin (`SUPER_ADMIN`)** | **Super Admin** (Tata kelola & audit) | Mengelola akun petugas, penugasan unit/gedung *orphan*, konfigurasi global, dan memantau log audit. | Mengelola akun & undangan aktivasi sekali pakai (`/admin/aktivasi#token=...`), proteksi *last-admin* (`409`), assignment gedung *orphan* (contoh: Gedung Serbaguna Barat), direktori global & tab Status Layanan (hanya baca), dan log audit tereduksi. **Tidak** melakukan approval operasional pengajuan. |

---

## 4. Alur Bisnis & Siklus Hidup Status Aktual

### Alur A: Pengajuan Fasilitas Umum — 2 Tahap (`PUBLIC_TWO_STAGE`)

1. **Eksplorasi & Cek Konflik:** Pemohon mencari fasilitas di `/fasilitas` atau memeriksa kalender anonim di `/kalender` (menggunakan irisan interval WIB berbatas akhir eksklusif: `09:00–11:00` bentrok dengan `10:00–12:00`, tidak bentrok dengan `11:00–13:00`).
2. **Pemilihan Jalur & Pengisian Wizard 5 Tahap (`/pengajuan/baru`):**
   - Pemohon memilih jalur **UKM / Ormawa / Unit Kampus** (bila sudah masuk sebagai akun mahasiswa UKM/Ormawa, profil awal otomatis terisi).
   - Mengisi data ruangan & waktu WIB (dengan peringatan dini bila ada `POTENTIAL` konflik atau pemblokiran bila `SLOT_UNAVAILABLE`), identitas pemohon, detail kegiatan & preferensi fleksibilitas waktu/ruang alternatif, unggah dokumen tahap awal (`INITIAL`), serta persetujuan ketentuan.
   - Pengiriman memakai kunci idempotensi (`idempotency_key`), menghasilkan nomor referensi pengajuan, **Versi 1 (`revision_number: 1`)**, dan kode akses privat 128-bit sekali tampil di `/pengajuan/berhasil`.
3. **Tahap 1 — Pemeriksaan Surat oleh DKKA/Ditmawa (`/admin/ditmawa/pengajuan`):**
   - Status awal: Surat `PENDING_REVIEW`, Booking `NOT_SUBMITTED`.
   - DKKA dapat **Menyetujui Surat (`APPROVED`)**, **Meminta Revisi (`REVISION_REQUIRED`)**, atau **Menolak (`REJECTED`)** dengan alasan publik wajib.
   - Saat surat disetujui (`APPROVED`), sistem mencatat `letter_approved_revision_id = active_revision_id`, sedangkan **status booking tetap `NOT_SUBMITTED`** dengan pesan jelas bahwa ruangan belum dikonfirmasi ASUS/LOGAS.
4. **Penerusan ke Pengelola Gedung (`/pengajuan/[id]/ajukan-gedung`):**
   - Setelah surat ACC, pemohon mengunggah dokumen syarat tahap gedung (`BUILDING_SUBMIT`) bila disyaratkan oleh policy ruangan, lalu mengirim pengajuan ke antrean LOGAS/ASUS.
   - Status booking berubah menjadi `PENDING` dan data pengajuan baru terbuka bagi pengelola gedung terkait.
5. **Tahap 2 — Peninjauan & Konfirmasi Slot oleh LOGAS/ASUS (`/admin/logas/pengajuan`):**
   - LOGAS memeriksa konflik terbaru, kelayakan ruangan, dan kecocokan versi surat (`letter_approved_revision_id === active_revision_id`).
   - Keputusan yang tersedia: **Konfirmasi Booking (`CONFIRMED`)** (mengunci slot di kalender secara eksklusif), **Minta Revisi Booking (`REVISION_REQUIRED`)**, **Tolak Booking (`REJECTED`)**, atau **Kirim Penawaran Alternatif (`CREATE_OFFER`)**.
   - Konfirmasi pada satu pengajuan otomatis memperbarui status konflik pengajuan lain di slot yang sama menjadi `SLOT_UNAVAILABLE` tanpa menghapus surat ACC mereka.

### Alur B: Pengajuan Fasilitas Fakultas — 1 Tahap Atomik (`FACULTY_ONE_STAGE`)

1. Pemohon memilih ruangan milik fakultas (mis. ruangan Fakultas Informatika atau Fakultas Ekonomi & Bisnis) di `/pengajuan/baru`.
2. Pengajuan langsung masuk ke antrean Admin Fakultas pemilik ruangan (`/admin/fakultas/pengajuan`) tanpa melalui antrean DKKA/Ditmawa.
3. Admin Fakultas melakukan **Persetujuan Atomik (`APPROVE_FACULTY_ATOMIC`)**: dalam satu transaksi, `letter_status` berubah menjadi `APPROVED` dan `booking_status` menjadi `CONFIRMED`, serta entri kalender terkunci dibuat.
4. Jika terjadi bentrok slot atau konflik versi (`409`), transaksi dibatalkan sepenuhnya (**rollback aman**) sehingga tidak ada surat maupun booking yang terlanjur berubah menjadi disetujui.

### Alur C: Jalur Mahasiswa Mandiri (`MAHASISWA_MANDIRI`)

1. Di halaman `/pengajuan/baru` (atau saat masuk menggunakan akun **Mahasiswa Mandiri**), pemohon memilih **Mahasiswa Mandiri (Tanpa Afiliasi Organisasi / Fakultas)**.
2. Formulir pengajuan resmi **tidak ditampilkan** dan tombol kirim pengajuan booking tidak tersedia. Sistem menampilkan **Jalur Konsultasi Mahasiswa Mandiri** dengan penanda status **`Hak peminjaman: belum terverifikasi`** dan arahan: *"Hubungi unit pengelola fasilitas/ASUS untuk memverifikasi ketentuan pemohon mandiri."*
3. Pemohon dapat mengisi **Formulir Minat Konsultasi — Permintaan Informasi** yang disimpan terpisah pada `consultationInquiries` dengan referensi `INFO-2026-...` dan dicatat di log audit (`CONSULTATION_INQUIRY_RECORDED`).
4. Pengiriman langsung ke API `createApplication` dengan kategori `MAHASISWA_MANDIRI` juga ditolak keras di level engine dengan error `422`.

### Alur D: Manajemen Konflik, Optimizer Lokal & Pemulihan/Revisi

1. **Deteksi Konflik Terpadu (`/admin/logas/konflik` & `/admin/fakultas/konflik`):** Pengajuan yang saling bertabrakan dikelompokkan dalam `ConflictGroup`. Pengajuan fasilitas umum yang belum dikirim ke gedung (`NOT_SUBMITTED`) tetap diisolasi secara anonim (`pre_submit_aggregate_count`).
2. **Optimizer Deterministik Lokal:** Petugas menjalankan job optimasi (`RUN_OPTIMIZER`) yang mengevaluasi slot berdasar grid 30 menit WIB, kapasitas ruangan, fasilitas wajib, jam operasional, buffer waktu, preferensi fleksibilitas pemohon, serta entri terkunci (`CONFIRMED` / `ACTIVE_BLOCK`).
3. **Penawaran Alternatif (`AlternativeOffer`):** Hasil optimizer maupun pilihan manual petugas dikirim sebagai penawaran (`OPEN`) dengan batas waktu WIB (`expires_at`). Mengirim penawaran **tidak** mengunci ruangan atau mengonfirmasi booking secara otomatis.
4. **Pemulihan / Penerimaan Alternatif oleh Pemohon (`/pengajuan/[id]/alternatif` & `/pengajuan/[id]/pemulihan`):**
   - Sebelum pemohon menyetujui perubahan ruang/waktu, sistem menampilkan pratinjau dampak dari `computeRecoveryImpact`:
     - Dampak persetujuan: `NONE`, `REVALIDATE_LETTER`, `RESET_LETTER_AND_BOOKING`, atau `REROUTE_OWNER` (bila berpindah lintas unit/fakultas).
     - Dampak per dokumen: `KEEP`, `REVIEW`, atau `REPLACE` (wajib unggah ulang sebelum kirim bila `REPLACE`).
     - Pemberitahuan netral: perubahan jadwal/ruangan memicu **peninjauan dokumen terkait** dan tidak mewariskan persetujuan lama secara otomatis.
   - Setelah dikonfirmasi pemohon, sistem menerbitkan **revisi baru (`Versi 2`, dst.)** sambil mempertahankan ID pengajuan, histori revisi, dan riwayat keputusan lama.

### Alur E: Pelacakan, Akses Privat Tamu & Pembatalan

- **Pelacakan Publik (`/lacak`):** Pemohon dapat melacak berdasarkan nomor referensi (ringkasan status tanpa PII sensitif) atau melihat daftar **Pengajuan Saya** bila sedang login sebagai akun mahasiswa.
- **Akses Privat Tamu:** Detail lengkap (`/pengajuan/[id]`) dilindungi oleh kode akses 128-bit (diverifikasi via hash SHA-256). Jika dibuka melalui tautan `#access=...`, fragmen hash langsung dihapus dari URL pada saat mount (`history.replaceState`) agar tidak tertinggal di riwayat browser.
- **Pembatalan:** Pengajuan sebelum konfirmasi dapat dibatalkan langsung oleh pemohon; pengajuan yang sudah `CONFIRMED` menggunakan alur **Permintaan Pembatalan (`REQUESTED`)** yang diputuskan secara atomik (`APPROVED`/`DENIED`) oleh pengelola fasilitas terkait, dan bila disetujui otomatis melepaskan slot di kalender.

### Model Status Domain Aktual (`src/types/domain.ts`)

Sistem memisahkan status ke dalam dimensi independen berikut:

| Dimensi Status | Nilai Enum Aktual | Makna Operasional |
|---|---|---|
| **`letter_status`** | `PENDING_REVIEW`, `REVISION_REQUIRED`, `APPROVED`, `REJECTED` | Status pemeriksaan surat administrasi (DKKA/Ditmawa pada 2 tahap; Admin Fakultas pada 1 tahap). |
| **`booking_status`** | `NOT_SUBMITTED`, `PENDING`, `REVISION_REQUIRED`, `CONFIRMED`, `REJECTED`, `CANCELLED` | Status alokasi ruangan & penguncian slot kalender oleh pengelola fasilitas. |
| **`conflict_state`** | `NONE`, `POTENTIAL`, `SLOT_UNAVAILABLE` | Status risiko bentrok terhadap permintaan pending lain (`POTENTIAL`) atau jadwal terkunci (`SLOT_UNAVAILABLE`). |
| **`cancellation_status`** | `NONE`, `REQUESTED`, `APPROVED`, `DENIED` | Status permintaan pembatalan pasca-konfirmasi. |
| **`request_lifecycle`** | `ACTIVE`, `CLOSED` | Status siklus hidup keseluruhan pengajuan. |
| **`OfferStatus`** | `OPEN`, `ACCEPTED`, `DECLINED`, `EXPIRED`, `INVALIDATED` | Status penawaran alternatif dari pengelola fasilitas. |

---

## 5. Spesifikasi Fungsional & Status Implementasi (FR-01 – FR-10)

| ID | Kebutuhan Fungsional | Status di Sistem Saat Ini (M1) | Keterangan Implementasi & Penyesuaian Terkini |
|---|---|---|---|
| **FR-01** | Penanda konteks layanan & kejujuran batasan prototipe | **Disesuaikan & Aktif** | Sesuai kebutuhan presentasi antarmuka bersih, banner/teks hardcode *"simulasi"*, *"demo"*, dan *"prototipe"* telah dihapus dari layar publik/admin utama agar UI tampil siap pakai (`Portal Terpadu Kampus · WIB`, `Katalog LOGAS / TERRAS`, tab `Status Layanan`). Keterangan penyimpanan lokal terisolasi tetap tersedia secara informasional di halaman `/privasi` dan tab `Status Layanan` (Hanya Baca) Super Admin, serta tidak ada klaim integrasi live kampus atau AI/OR-Tools server-side. |
| **FR-02** | Jalur mahasiswa mandiri (`MAHASISWA_MANDIRI`) | **Terimplementasi Penuh** | Pemilih jalur di `BookingWizard` memisahkan organisasi vs. mahasiswa mandiri, mengalihkan mandiri ke `MandiriConsultationPanel` (`Hak peminjaman: belum terverifikasi`), menolak pembuatan booking di engine (`422`), dan menyimpan permintaan informasi terpisah (`INFO-2026-...`). |
| **FR-03** | Pemisahan status surat & booking secara konsisten | **Terimplementasi Penuh** | `LetterStatus` dan `BookingStatus` terpisah di seluruh kartu, detail, tracking, DKKA, dan LOGAS. Saat DKKA menyetujui surat, booking tetap `NOT_SUBMITTED` dengan pesan bahwa alokasi ruangan belum dikonfirmasi ASUS/LOGAS. Petugas DKKA tidak memiliki tombol konfirmasi slot. |
| **FR-04** | Pencarian ruangan & deteksi konflik gabungan | **Terimplementasi Penuh** | `FacilityCatalog`, `FacilityDetailView`, dan `CalendarWorkspace` menggabungkan filter kapasitas/fasilitas/slot WIB dengan 3 kondisi eksplisit (`Tersedia pada slot`, `POTENTIAL` pending, `SLOT_UNAVAILABLE` terkunci) memakai irisan interval eksklusif. Data menampilkan 51 ruangan (42 impor lokal referensi LOGAS/TERRAS + 42 foto lokal). |
| **FR-05** | Penjadwalan ulang, revisi berversi & status dokumen netral | **Terimplementasi Penuh** | Pemilihan alternatif/pemulihan mempertahankan ID kegiatan & histori (`Versi 1`, `Versi 2`, ...), menampilkan dampak dokumen (`KEEP`/`REVIEW`/`REPLACE`), memakai pemberitahuan netral *perlu peninjauan dokumen*, dan tidak mewariskan persetujuan lama otomatis. |
| **FR-06** | Transparansi bahasa optimizer lokal | **Terimplementasi Penuh** | `OptimizerWorkspace` dan `optimizer.ts` menjelaskan masukan (kapasitas, fasilitas, rentang waktu WIB, tingkat konflik) sebagai mesin penjadwalan deterministik lokal tanpa klaim server backend, AI, atau OR-Tools. |
| **FR-07** | Validasi kecocokan versi surat sebelum konfirmasi ASUS/LOGAS | **Terimplementasi Penuh (M1)** | Operasi `CONFIRM` di `state-machine.ts` memverifikasi `letter_approved_revision_id === active_revision_id`, `expected_version`, status surat `APPROVED`, ketersediaan slot, dan cakupan operator; menolak dengan `409 REVISION_MISMATCH` bila versi tidak cocok. *(Untuk M2: dipindahkan ke transaksi database server).* |
| **FR-08** | Audit trail lengkap dengan identitas revisi & waktu WIB | **Terimplementasi Penuh (M1)** | `audit.ts` mencatat `actor_id`, `actor_role`, `action`, `timestamp` (WIB), `entity_ref`, `revision_id`, `revision_number`, `outcome`, `reason`, dan `redacted_diff` pada setiap keputusan, pengajuan, revisi, dan permintaan informasi. |
| **FR-09** | Backend multi-perangkat & kontrol akses server | **Tahap M2 (Belum di M1)** | M1 fokus prototipe frontend dengan `localStorage` v2 + sinkronisasi antar-tab `BroadcastChannel` pada browser yang sama. Implementasi backend PostgreSQL, API otorisasi server, dan locking transaksi paralel dijadwalkan di M2. |
| **FR-10** | Autentikasi mahasiswa & petugas (M1 terpadu; M2 SSO resmi) | **Terimplementasi M1 / SSO di M2** | Di M1, akses akun mahasiswa (`UKM`, `Ormawa`, `Mahasiswa Mandiri`) dan petugas (`Ditmawa`, `LOGAS/ASUS`, `LOGAS GSG`, `Admin Fakultas FIF/FEB`, `Super Admin`) dipusatkan pada **`/admin/login`** (panel **Akses Cepat Akun**) dengan isolasi sesi ketat (sesi mahasiswa tidak memiliki akses admin). Navbar publik bersih tanpa dropdown. Integrasi SSO resmi Telkom University (OIDC/SAML server-side) menjadi target M2 setelah izin pengelola identitas kampus diperoleh. |

---

## 6. Peta Halaman, Navigasi & Desain Antarmuka Terkini

### A. Navigasi Publik Bersih (`PublicNavbar` & `MobileNavDrawer`)

- **Menu Utama:** `Beranda` (`/`), `Fasilitas` (`/fasilitas`), `Kalender` (`/kalender`), `Lacak Pengajuan` (`/lacak`), `Panduan` (`/panduan`).
- **Aksi Kanan Navbar (Desktop ≥ 1200px):**
  - Saat belum login mahasiswa: tombol **`Masuk`** (mengarah ke `/admin/login`) + tombol utama **`Ajukan Peminjaman`** (`/pengajuan/baru`). Tidak ada dropdown pemilih akun di navbar.
  - Saat login mahasiswa aktif: chip nama pengguna (tautan ke `/lacak`) + tombol **`Keluar`** + tombol utama **`Ajukan Peminjaman`**.
- **Drawer Mobile (< 1200px):** Menu vertikal rapi + tombol **`Ajukan Peminjaman`** + tombol **`Masuk Akun`** (atau status sesi aktif + **`Keluar`**).

### B. Halaman Login Terpadu (`/admin/login`)

- **Judul:** `Masuk ke AlurRuang` dengan formulir email & kata sandi untuk akun petugas.
- **Panel `Akses Cepat Akun`** (lebar kontainer `max-w-[480px]`, seluruh teks tampil utuh tanpa terpotong elipsis):
  1. **Pemohon & Mahasiswa:** `Mahasiswa (UKM)` (Citra Dewi), `Mahasiswa (Ormawa)` (Bayu Pratama), `Mahasiswa Mandiri` (Rafi Pratama) — mengaktifkan sesi mahasiswa dan mengarahkan ke halaman asal (`?next=...`) atau `/`.
  2. **Petugas & Pengelola:** `Ditmawa`, `LOGAS / ASUS` (*Semua gedung kampus*), `LOGAS (GSG)`, `Admin Fakultas (FIF)`, `Admin Fakultas (FEB)`, dan `Super Admin` — mengautentikasi sesi petugas dan mengarahkan ke dashboard peran terkait via `/admin`.

### C. Inventaris Rute Aplikasi (48+ Rute Terverifikasi Build)

| Kelompok | Daftar Rute Utama |
|---|---|
| **Portal Publik** | `/`, `/fasilitas`, `/fasilitas/[slug]`, `/kalender`, `/lacak`, `/lacak/hasil`, `/pengajuan/baru`, `/pengajuan/berhasil`, `/pengajuan/[id]`, `/pengajuan/[id]/revisi`, `/pengajuan/[id]/ajukan-gedung`, `/pengajuan/[id]/alternatif`, `/pengajuan/[id]/pemulihan`, `/pengajuan/[id]/bukti`, `/panduan`, `/privasi` |
| **Autentikasi & Sistem** | `/admin/login`, `/admin/aktivasi`, `/admin`, `/admin/profil`, `/403`, `/_not-found` |
| **Dashboard Ditmawa** | `/admin/ditmawa`, `/admin/ditmawa/pengajuan`, `/admin/ditmawa/pengajuan/[id]`, `/admin/ditmawa/kalender`, `/admin/ditmawa/fasilitas`, `/admin/ditmawa/riwayat` |
| **Dashboard LOGAS / ASUS** | `/admin/logas`, `/admin/logas/pengajuan`, `/admin/logas/pengajuan/[id]`, `/admin/logas/konflik`, `/admin/logas/konflik/[id]`, `/admin/logas/kalender`, `/admin/logas/gedung`, `/admin/logas/gedung/baru`, `/admin/logas/gedung/[id]`, `/admin/logas/ruangan`, `/admin/logas/ruangan/baru`, `/admin/logas/ruangan/[id]`, `/admin/logas/ruangan/[id]/aturan`, `/admin/logas/riwayat` |
| **Dashboard Admin Fakultas** | `/admin/fakultas`, `/admin/fakultas/pengajuan`, `/admin/fakultas/pengajuan/[id]`, `/admin/fakultas/konflik`, `/admin/fakultas/konflik/[id]`, `/admin/fakultas/kalender`, `/admin/fakultas/gedung`, `/admin/fakultas/gedung/baru`, `/admin/fakultas/gedung/[id]`, `/admin/fakultas/ruangan`, `/admin/fakultas/ruangan/baru`, `/admin/fakultas/ruangan/[id]`, `/admin/fakultas/ruangan/[id]/aturan`, `/admin/fakultas/riwayat` |
| **Dashboard Super Admin** | `/admin/super`, `/admin/super/akun`, `/admin/super/unit`, `/admin/super/assignment`, `/admin/super/fasilitas`, `/admin/super/konfigurasi`, `/admin/super/audit` |

---

## 7. Arsitektur Data: Penyimpanan Lokal (M1) & Target Backend (M2)

### A. Penyimpanan Aktual M1 (Frontend Lokal)

- **State Utama:** `localStorage` pada kunci `alurruang:db:v1` (`DB_SCHEMA_VERSION = 2`) yang menyimpan seluruh entitas `AlurRuangDb`: `units`, `buildings` (19), `rooms` (51), `roomPolicies`, `applications` (23 skenario seed), `calendarEntries`, `conflictGroups`, `optimizationJobs`, `offers`, `adminAccounts`, `adminCredentials` (SHA-256 salted), `adminSessions`, `guestTokens`, `activationTokens`, `auditLogs`, `consultationInquiries`, `globalConfig`, `tempUploads`, `idempotencyRecords`, dan `rateLimits`.
- **Sinkronisasi Multi-Tab:** `BroadcastChannel('alurruang-sync')` menyinkronkan perubahan antar-tab pada profil browser yang sama.
- **Berkas Dokumen:** Disimpan secara biner di **IndexedDB** (`src/lib/engine/blob-store.ts`), sehingga pratinjau dokumen PDF/gambar bekerja lokal tanpa server unggahan.
- **Katalog Aset Lokal:** 42 ruangan dan 42 berkas foto dari referensi `logas.id/booking/` disimpan statis di `src/lib/engine/logas-catalog.ts` dan `public/images/rooms/*` (dilengkapi `source_label: 'LOGAS_TERRAS_IMPORT'`) agar pemuatan instan tanpa request jaringan eksternal.
- **Kontrol Konkurensi:** Optimistic locking berbasis field `version` pada pengajuan, penawaran, gedung, ruangan, dan konfigurasi (`409 STALE_VERSION` memicu modal pembaruan data).

### B. Rekomendasi Skema Relasional M2 (Saat Beralih ke Backend Bersama)

| Tabel Target | Field Minimum | Aturan Integritas Server (M2) |
|---|---|---|
| `users` | `id`, `role`, `organization_id?`, `identity_provider?`, `external_subject_id?` | Pemetaan subjek SSO ke ID internal; otorisasi dan afiliasi UKM diverifikasi di server. |
| `facilities` | `id`, `building_id`, `owner_unit_id`, `facility_type`, `capacity`, `amenities`, `source_label` | Sumber data bertanda `SYNTHETIC`, `LOGAS_TERRAS_IMPORT`, atau `OFFICIAL` (bila berizin). |
| `applications` | `id`, `reference`, `owner_id`, `applicant_category`, `approval_route`, `active_revision_id`, `letter_approved_revision_id`, `version` | ID permanen antar-revisi; menolak `MAHASISWA_MANDIRI` dari alur booking resmi. |
| `application_revisions` | `id`, `application_id`, `revision_number`, `room_id`, `start_iso`, `end_iso`, `change_summary` | Immutable setelah dikirim. |
| `decisions` | `id`, `application_id`, `revision_id`, `stage`, `action`, `result`, `actor_id`, `actor_role`, `timestamp` | Terikat ke `revision_id` untuk validasi FR-07. |
| `calendar_entries` | `id`, `room_id`, `application_id?`, `source_type`, `start_iso`, `end_iso`, `status` | PostgreSQL `EXCLUDE USING gist` untuk memastikan maksimal 1 entri `CONFIRMED`/`ACTIVE_BLOCK` per ruangan pada interval tumpang tindih. |
| `consultation_inquiries` | `id`, `reference`, `applicant_name`, `email`, `preferred_room_id?`, `topic`, `notes`, `created_at` | Terpisah total dari `applications`. |
| `audit_events` | `id`, `entity_ref`, `revision_id?`, `revision_number?`, `actor_id`, `actor_role`, `action`, `outcome`, `timestamp` | Append-only di sisi server. |

---

## 8. Matriks Skenario Uji & Status Verifikasi

Pengujian otomatis saat ini terdiri dari **16 file test / 142 test Vitest**, dilengkapi verifikasi `tsc --noEmit`, `eslint .`, `next build` (48 rute), dan pengecekan HTTP 200 + stylesheet CSS pada server lokal.

| ID | Skenario Uji | Status | Bukti / Cakupan Verifikasi |
|---|---|---|---|
| **T01** | Banyak pengajuan (contoh skenario 5 event GSG) pada ruangan & jam sama tercatat dan menandai risiko pending (`POTENTIAL`). | **PASS (M1)** | `tests/unit/conflicts-and-optimizer.test.tsx`, `tests/engine/core-workflows.test.ts` |
| **T02** | DKKA mengesahkan surat (`APPROVED`), status booking tetap `NOT_SUBMITTED` dan tidak otomatis `CONFIRMED`. | **PASS (M1)** | `tests/unit/ditmawa-and-review.test.tsx`, `tests/engine/core-workflows.test.ts` |
| **T03** | LOGAS/ASUS mengonfirmasi satu slot menjadi `CONFIRMED`; pengajuan bentrok ditolak untuk slot sama dan mendapat jalur penawaran alternatif. | **PASS (M1)** | `tests/unit/logas-and-master.test.tsx`, `tests/unit/conflicts-and-optimizer.test.tsx` |
| **T04** | Pemohon memilih alternatif/pemulihan ruang atau waktu → revisi baru tercipta, data kegiatan terjaga, ACC lama tidak diwariskan otomatis, tampil status *perlu peninjauan dokumen*. | **PASS (M1)** | `tests/engine/optimizer-and-recovery.test.ts`, `tests/engine/prd-v21-compliance.test.ts` |
| **T05** | Mahasiswa mandiri memilih jalur tanpa afiliasi → dialihkan ke panduan konsultasi ASUS, booking ditolak (`422`), permintaan informasi tersimpan terpisah (`INFO-2026-...`). | **PASS (M1)** | `tests/engine/prd-v21-compliance.test.ts`, `tests/unit/prd-v21-ui.test.tsx` |
| **T06** | Akun mahasiswa/UKM mencoba aksi petugas (`getMe`, `decideApplication`) → ditolak (`401`). | **PASS (M1)** | `tests/engine/prd-v21-compliance.test.ts` *(M2: ditegakkan juga di server)* |
| **T07** | LOGAS mencoba `CONFIRM` ketika `letter_approved_revision_id !== active_revision_id` → ditolak `409 REVISION_MISMATCH`. | **PASS (M1)** | `tests/engine/prd-v21-compliance.test.ts` |
| **T08** | Tidak ada alternatif layak (`NO_SOLUTION` / `UNKNOWN`) → pesan keterbatasan jujur tampil dan memberi opsi ubah kriteria. | **PASS (M1)** | `tests/unit/conflicts-and-optimizer.test.tsx`, `tests/engine/optimizer-and-recovery.test.ts` |
| **T09** | Sinkronisasi lintas dua browser/perangkat berbeda antara pemohon, DKKA, dan ASUS. | **Lingkup M2** | Di M1 disinkronkan lintas tab pada browser yang sama via `BroadcastChannel`. |
| **T10** | Dua operator mengonfirmasi interval overlap secara paralel di server (maks. 1 `CONFIRMED`). | **Lingkup M2** | Di M1 dijaga optimistic locking `expected_version` (`409 STALE_VERSION`) & cek fixed overlap. |
| **T11** | Pencegahan duplikasi submit saat klik ganda / retry jaringan menggunakan `idempotency_key`. | **PASS (M1)** / M2 server | Terverifikasi di `tests/engine/core-workflows.test.ts` (engine lokal); perlu persistensi DB pada M2. |
| **T12** | Responsivitas mobile (375px), tablet (768px), desktop (≥1200px), navbar bersih & login terpadu. | **PASS (M1)** | `tests/unit/overlays-and-shells.test.tsx`, `tests/hygiene-and-routes.test.ts`, verifikasi CSS & rute live. |
| **T13** | Login mahasiswa via penyedia SSO Telkom University resmi (OIDC/SAML). | **Lingkup M2** | Menunggu izin & spesifikasi integrasi resmi kampus. |
| **T14** | Penolakan akses lintas pemilik/peran oleh server meski token SSO valid. | **Lingkup M2** | Dijadwalkan pada implementasi middleware & API backend M2. |
| **T15** | Penanganan callback SSO tidak valid, sesi kedaluwarsa, dan logout aman tanpa kebocoran token. | **Lingkup M2** | Di M1, sanitasi URL hash `#access=` & `#token=` serta pencabutan sesi telah teruji di `applicant-portal.test.tsx` & `overlays-and-shells.test.tsx`. |

---

## 9. Panduan Alur Demo Presentasi (3–5 Menit)

Alur demonstrasi yang dapat langsung dijalankan di **satu browser** (`http://localhost:3000`):

1. **Katalog & Kalender Terpadu (`/` → `/fasilitas` → `/kalender`):** Tunjukkan 51 ruangan (termasuk katalog & foto lokal dari referensi LOGAS/TERRAS), filter fasilitas, dan pembedaan slot tersedia, risiko pending (`POTENTIAL`), serta slot terkunci (`CONFIRMED`) secara anonim.
2. **Akses Masuk Terpadu (`/admin/login`):** Tunjukkan navbar publik yang bersih, klik **`Masuk`**, lalu perlihatkan panel **`Akses Cepat Akun`** yang menyatukan akun **Pemohon & Mahasiswa** serta **Petugas & Pengelola**.
3. **Jalur Mahasiswa Mandiri (`/pengajuan/baru`):** Masuk sebagai **Rafi Pratama (Mahasiswa Mandiri)** atau pilih jalur mandiri → tunjukkan pemblokiran booking resmi dan pencatatan **Permintaan Informasi** (`INFO-2026-...`).
4. **Alur 2 Tahap Fasilitas Umum (UKM → DKKA → LOGAS/ASUS):**
   - Masuk sebagai **Citra Dewi (UKM)** → lihat *Pengajuan Saya* di `/lacak` atau buat pengajuan baru di `/pengajuan/baru`.
   - Beralih ke **Ditmawa** di `/admin/login` → sahkan surat (`APPROVED`) dan tunjukkan booking masih `NOT_SUBMITTED` (ruangan belum terkunci).
   - Beralih ke **LOGAS / ASUS** → tunjukkan konflik GSG di `/admin/logas/konflik`, jalankan **Optimizer Lokal**, kirim **Penawaran Alternatif**, dan konfirmasi 1 slot menjadi `CONFIRMED`.
5. **Revisi / Pemulihan & Alur 1 Tahap Fakultas:**
   - Tunjukkan pratinjau dampak revisi (`Versi 2`, status *perlu peninjauan dokumen*) saat pemohon memilih alternatif.
   - Beralih ke **Admin Fakultas (FIF)** → tunjukkan persetujuan **1 tahap atomik** (surat + booking disahkan bersamaan) dan isolasi penuh dari FEB/Ditmawa.
6. **Tata Kelola Super Admin:** Beralih ke **Super Admin** → tunjukkan assignment gedung *orphan*, log audit tereduksi ber-`revision_id`, dan tab **Status Layanan (Hanya Baca)**.

---

## 10. Pertanyaan Kebijakan Terbuka untuk Validasi Kampus (ASUS / DKKA / IT)

Daftar berikut tetap dicatat sebagai bahan validasi resmi dan **tidak diasumsikan sebagai aturan otomatis** dalam kode:

1. Saat beberapa permintaan masuk untuk slot yang sama, apakah ASUS memakai asas urutan kedatangan dokumen, kelengkapan berkas, prioritas kategori kegiatan, atau diskresi petugas?
2. Ketika slot dialokasikan ke pemohon lain dan pemohon berpindah ruang/jadwal, kapan surat DKKA lama cukup diparaf/direvisi dan kapan wajib penerbitan surat baru?
3. Apakah mahasiswa mandiri tanpa sponsor organisasi/fakultas memiliki jalur resmi peminjaman ruangan, atau hanya melalui mekanisme konsultasi/penjamin unit tertentu?
4. Apakah data pengajuan *pending* pada LOGAS/TERRAS dapat dibuka untuk operator/pemohon secara teknis dan administratif bila integrasi M2 diajukan?
5. Siapa pemilik otoritatif data master ruangan, kapasitas, fasilitas, dan jadwal blokir pemeliharaan?
6. Apakah AlurRuang dapat didaftarkan sebagai *relying party* SSO Telkom University (protokol OIDC/SAML, daftar atribut yang diizinkan, dan prosedur registrasi)?
7. Bagaimana verifikasi keanggotaan/kepengurusan UKM & Ormawa dilakukan setelah mahasiswa terautentikasi lewat SSO, dan apakah petugas DKKA/ASUS menggunakan direktori identitas yang sama?
