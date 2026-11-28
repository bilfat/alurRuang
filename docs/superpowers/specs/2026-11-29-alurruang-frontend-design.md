# AlurRuang — Frontend Architecture & Implementation Design Specification

| Metadata | Nilai |
|---|---|
| Tanggal | 29 November 2026 |
| Proyek | AlurRuang — Portal Peminjaman Fasilitas Kampus (Frontend-Only Strict Simulation) |
| Referensi Utama | `docs/prd-frontend.md` v1.0 & `docs/design.md` v1.0 |
| Pendekatan Terpilih | **Opsi C (Hybrid)** — Typed API Contract + Browser Engine (`localStorage` + `IndexedDB` + `BroadcastChannel`) + Dual-Mode Modal/Drawer & Route |
| Mode Simulasi | **Ketat (Production-like)** — tanpa pintasan demo/quick-login di UI; seluruh sesi, kode akses, dan izin berjalan nyata |
| Status | Final siap disetujui pengguna (lolos builder-check) |

---

## 1. Intent & The Why

AlurRuang menyatukan katalog fasilitas kampus, kalender ketersediaan, pengajuan surat, persetujuan berjenjang sesuai pemilik fasilitas, konfirmasi booking, deteksi benturan jadwal, rekomendasi alternatif, serta pemulihan pengajuan (*application recovery*) dalam satu portal web.

Implementasi ini berfokus pada **frontend-only**, tetapi sistem **wajib berjalan hidup secara end-to-end** tanpa backend eksternal. Artinya, setiap aksi yang dilakukan pada satu peran (misalnya Pemohon mengajukan peminjaman → Admin Ditmawa menyetujui surat → Pemohon mengajukan ke gedung → Admin LOGAS mengonfirmasi booking → konflik terdeteksi → optimizer dijalankan → penawaran dikirim → pemohon memilih pemulihan → audit log tercatat) harus benar-benar mengubah state bersama, menegakkan aturan bisnis & otorisasi, memvalidasi file unggahan, serta menjaga konsistensi visual di seluruh perangkat.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
1. **End-to-end functional frontend-only system:** Seluruh 12 proses bisnis, 60 spesifikasi halaman, 38 pola modal/drawer, 5 jenis akses, 6 dimensi status (24 enum), dan 8 kondisi halaman global bekerja secara nyata dan persisten antar-reload serta sinkron antar-tab.
2. **Design system consistency:** 100% mengacu pada `docs/design.md` (*Clear Space, Clear Flow* — light theme, Teal `#0F766E` + Slate, `Plus Jakarta Sans` + `Inter`, glassmorphism selektif, WCAG AA contrast, semantik warna tegas).
3. **Modal-first ergonomics without breaking routes:** Memanfaatkan modal dan slide-over drawer secara optimal agar pengguna tidak terus-menerus berpindah halaman untuk aksi rutin/CRUD cepat, sambil tetap menyediakan seluruh 60 URL route PRD secara penuh untuk deep-link, bookmark, dan refresh.
4. **Fluid responsive auto-layout & purposeful motion:** Tampilan bebas pecah/overflow dari `320px` hingga `1920px`, dilengkapi animasi keluar-masuk konten menggunakan Motion for React (`motion/react` / Framer Motion) yang menghormati `prefers-reduced-motion`.
5. **Production-like strictness:** Zero pintasan demo di UI; autentikasi petugas, kode akses privat pemohon, token aktivasi sekali pakai, guard lintas scope, dan validasi konflik bekerja ketat sebagaimana sistem produksi.

### Non-Goals (Sesuai PRD MVP)
- Integrasi ke sistem kampus produksi (LOGAS asli, SSO kampus, ticketing, email/WA gateway aktif).
- Tanda tangan elektronik tersertifikasi atau bukti institusional palsu.
- Fitur P2: event berulang (*recurring*), booking multi-ruangan dalam satu pengajuan, billing, inventaris barang, analitik durasi ACC, LLM/AI prediktif, dark theme toggle.
- Bulk approve / bulk reject / bulk cancel.

### Anti-Goals (Kegagalan Meskipun Kode Berjalan)
- **Menampilkan kode referensi PRD di UI** (`P01`, `D01`, `L01`, `F01`, `S01`, `A01`, `X01`, `M01`, `B01`, dsb.) pada teks, badge, judul halaman, atau tooltip. Kode tersebut **hanya boleh ada di komentar kode**.
- **Mencampur status ACC Surat dan Booking Terkonfirmasi** (misalnya memakai warna hijau yang sama atau melabeli ACC Ditmawa sebagai "Peminjaman berhasil").
- **Menyediakan tombol pintasan demo / quick-switch role di UI** yang melanggar kesepakatan simulasi ketat.
- **Menumpuk modal di atas modal** (*stacked dialogs*) atau menghilangkan input form saat terjadi validasi/error jaringan/konflik 409.
- **Membuat data palsu atau auto-ACC:** Tidak ada angka `0` palsu saat loading/error, tidak ada skor "AI confidence", tidak ada auto-konfirmasi setelah optimasi, tidak ada foto stok kampus yang diklaim asli.
- **Kebocoran privasi publik:** Kalender publik dan pencarian tracking tidak boleh menampilkan nama pemohon, NIM, email, nama kegiatan orang lain, atau dokumen privat.

---

## 3. Constraints

### 3.1 Batasan Produk & Teknis yang Disepakati
1. **Frontend-only penuh (Standard Next.js Runtime, tanpa backend/DB eksternal)** — berjalan pada runtime Next.js standar (`next dev` / `next start` / Vercel standar; **bukan** static HTML `output: 'export'`, pilihan arsitektur untuk menjaga `src/middleware.ts` dan seluruh route dinamis `[id]` hasil pembuatan runtime tetap berfungsi penuh saat refresh/deep-link tanpa server database eksternal).
2. **Sistem benar-benar berjalan** — seluruh alur bisnis, state machine, concurrency check, upload/preview file, optimizer, dan audit log beroperasi secara deterministik.
3. **Acuan tunggal Design System** — `docs/design.md` untuk token warna, tipografi, spacing, radius, shadow, glassmorphism, komponen, kalender, status, dan motion.
4. **Konsistensi lintas seluruh halaman** — gunakan shared shells, shared workspaces, dan token CSS terpusat; tidak membuat tema terpisah per role.
5. **Cakupan penuh 100%** — seluruh 60 spesifikasi halaman, 38 pola overlay, 12 alur bisnis, 24 status, serta seluruh kondisi error/loading/empty/stale/permission hadir dan dapat diuji.
6. **Stack inti** — Next.js (App Router) + TypeScript strict + Motion for React (`motion/react`) untuk animasi masuk/keluar konten + Tailwind CSS yang dipetakan langsung ke CSS custom properties `design.md` + primitive UI aksesibel (Radix UI) + `lucide-react`.
7. **Auto-layout responsif menyeluruh** — `320px` sampai `1920px`, zero page-wide horizontal overflow, touch target `≥44px`, input `≥16px` di mobile.
8. **Standar kualitas UI/UX** — menerapkan skill `impeccable` (terpasang di `.agent/skills/impeccable`) bersama `antislop-ui`, `antislop-human`, dan `antislop-layoutmobile` saat implementasi dan audit visual. *(Catatan: skill `ui/ux promax` tidak tersedia di workspace ini dan telah disepakati memakai kombinasi tersebut).*
9. **Simulasi ketat 100% bersih tanpa kontrol demo di UI** — tidak ada tombol pintasan login/switch role, tidak ada tombol reset data, dan tidak ada saklar simulasi error di halaman mana pun (termasuk bagian *Mode Demo* di `/admin/super/konfigurasi` yang murni berstatus baca-saja / *read-only*). Kredensial uji & skenario data awal sintetis hanya didokumentasikan di `docs/seed-credentials.md`, sedangkan reset dataset dan simulasi kendala non-organik (T20 optimizer timeout/`UNKNOWN`, T44 submit network timeout, T50 unavailable service, T57 empty catalog) dipicu secara terprogram melalui *DevTools/test hooks* di `lib/engine/test-hooks.ts` serta skrip pengujian otomatis.
10. **Pemanfaatan popup/modal/drawer optimal** — aksi kontekstual dan form cepat menggunakan modal/drawer agar navigasi ringkas, sementara seluruh route PRD tetap aktif.
11. **Zero PRD markers di UI** — semua ID halaman/modal/proses PRD hanya dicatat sebagai komentar di source code (`// PRD Ref: ...`).

### 3.2 Aturan Bisnis Kritis (Ringkasan PRD §5)
- Interval `[start, end)` eksklusif di ujung kanan (`08.00–10.00` dan `10.00–12.00` tidak bentrok kecuali policy buffer aktif), selalu menggunakan zona waktu eksplisit **WIB (`Asia/Jakarta`)**.
- Hanya `CONFIRMED`, `BLOCK`, dan `EXTERNAL` yang mengunci slot; `PENDING` tetap dapat diajukan dengan peringatan (M02) dan tidak pernah mengunci slot.
- Fasilitas umum wajib dua tahap (Ditmawa ACC → Pemohon submit gedung → LOGAS konfirmasi); fasilitas fakultas satu tahap atomik (Fakultas setujui surat + konfirmasi booking sekaligus, tanpa halaman submit gedung).
- LOGAS hanya melihat jumlah agregat pending anonim sebelum pemohon melakukan submit tahap kedua; dokumen & identitas pemohon baru terbuka setelah submit gedung.
- Perubahan material (ruangan, tanggal/jam, judul event, penanggung jawab, dokumen inti) menginvalidasi ACC aktif (tetap tercatat historis) dan merutekan ulang review sesuai pemilik fasilitas target.
- Super Admin tidak memiliki aksi ACC/konfirmasi booking dan tidak dapat mengakses dokumen privat pemohon.
- Tidak ada hard-delete untuk data yang memiliki riwayat; penonaktifan memvalidasi dependensi aktif terlebih dahulu.

---

## 4. Approaches Considered & Selected Approach

Tiga arsitektur frontend-only dievaluasi sebelum menyusun desain ini:

| Opsi | Ringkasan Arsitektur | Kelebihan | Trade-Off |
|---|---|---|---|
| **Opsi A — Pure `localStorage` + Modal Standar** | Engine TypeScript di browser dengan `localStorage` + 38 modal standar dan halaman penuh untuk semua form. | Paling sederhana, 100% statis. | File upload PDF/foto tidak bertahan setelah reload (batas kuota `localStorage`); form master/revisi banyak memaksa pindah halaman. |
| **Opsi B — Next.js Route Handlers + JSON File Store** | API `/api/*` di server dev dengan file JSON lokal & cookie `HttpOnly`. | Paling mirip server produksi; SSR guard server-side. | Tidak murni frontend-only; gagal persisten di hosting serverless/statis tanpa DB eksternal. |
| **Opsi C — Hybrid: Typed API Contract + Browser Engine (`localStorage` + `IndexedDB` + `BroadcastChannel`) + Dual-Mode Modal/Drawer & Route *(Dipilih)*** | Kontrak `lib/api/*` identik dengan PRD §18; dibelakangnya Browser Engine dengan `localStorage` (state relasional), `IndexedDB` (blob PDF/foto asli), `BroadcastChannel` (sinkron antar-tab), cookie sesi untuk Next.js `middleware.ts` guard, dan dual-mode modal/drawer + 60 route penuh. | 100% frontend-only tanpa backend/DB eksternal (jalan mulus di `next dev` / `next start` / Vercel standar), upload & preview file PDF/gambar hidup sungguhan, UX cepat berbasis modal/drawer sambil menjaga 60 route dinamis PRD utuh, serta siap tempel backend asli kapan saja tanpa ubah UI. | Membutuhkan fondasi lapisan engine & overlay manager yang disiplin sejak milestone awal (memakai Next.js runtime standar, bukan `output: 'export'`). |

**Keputusan:** Pengguna memilih **Opsi C** karena memenuhi seluruh batasan secara utuh tanpa kompromi pada fungsionalitas file upload, konsistensi route, maupun pengalaman popup/drawer.

---

## 5. System Architecture (Opsi C)

### 5.1 Struktur Direktori Proyek

```text
src/
  app/
    layout.tsx                        # Fonts (Plus Jakarta Sans, Inter), tokens, skip-link, MotionProvider, OverlayHost, ToastHost
    globals.css                       # Import tokens.css + Tailwind theme mapping + base accessible rules
    (public)/
      layout.tsx                      # PublicShell (sticky glass navbar, main#main-content, footer simulasi)
      template.tsx                    # PageEnter (public: fade + y:8, 220ms)
      page.tsx                        # // PRD Ref: P01 — Beranda
      fasilitas/
        page.tsx                      # // PRD Ref: P02 — Daftar Fasilitas
        [slug]/page.tsx               # // PRD Ref: P03 — Detail Fasilitas
      kalender/page.tsx               # // PRD Ref: P04 — Kalender Fasilitas
      pengajuan/
        baru/page.tsx                 # // PRD Ref: P05 — Wizard Pengajuan Baru
        berhasil/page.tsx             # // PRD Ref: P06 — Pengajuan Diterima
        [id]/
          page.tsx                    # // PRD Ref: P09 — Detail Privat & Tracking
          revisi/page.tsx             # // PRD Ref: P10 — Revisi Pengajuan
          ajukan-gedung/page.tsx      # // PRD Ref: P11 — Submit Tahap Kedua
          alternatif/page.tsx         # // PRD Ref: P12 — Daftar Alternatif
          pemulihan/page.tsx          # // PRD Ref: P13 — Pemulihan Pengajuan
          bukti/page.tsx              # // PRD Ref: P14 — Bukti & Dokumen Privat
      lacak/
        page.tsx                      # // PRD Ref: P07 — Cari Pengajuan
        hasil/page.tsx                # // PRD Ref: P08 — Hasil Tracking Ringkas
      panduan/page.tsx                # // PRD Ref: P15 — Panduan & FAQ
      privasi/page.tsx                # // PRD Ref: P16 — Privasi & Ketentuan
    admin/
      (auth)/
        layout.tsx                    # Clean auth shell tanpa sidebar
        login/page.tsx                # // PRD Ref: A01 — Login Petugas
        aktivasi/page.tsx             # // PRD Ref: A02 — Aktivasi / Reset Sandi
      (protected)/
        layout.tsx                    # Role-aware AdminShell (sidebar 248/72px, topbar 64px, scope selector, auth guard)
        template.tsx                  # PageEnter (admin: fade 150ms)
        page.tsx                      # // PRD Ref: A04 — Role Redirect
        profil/page.tsx               # // PRD Ref: A03 — Profil Admin
        ditmawa/                      # // PRD Ref: D01–D06 (overview, pengajuan, pengajuan/[id], kalender, fasilitas, riwayat)
        logas/                        # // PRD Ref: L01–L12 (overview, pengajuan, pengajuan/[id], kalender, gedung, gedung/baru, gedung/[id], ruangan, ruangan/baru, ruangan/[id], ruangan/[id]/aturan, konflik, konflik/[id], riwayat)
        fakultas/                     # // PRD Ref: F01–F12 (paralel terhadap LOGAS, satu tahap atomik)
        super/                        # // PRD Ref: S01–S07 (overview, akun, unit, assignment, konfigurasi, audit, fasilitas)
    403/page.tsx                      # // PRD Ref: X01 — Akses Ditolak
    not-found.tsx                     # // PRD Ref: X02 — Halaman Tidak Ditemukan
    error.tsx                         # // PRD Ref: X03 — Kesalahan Layanan
  styles/
    tokens.css                        # Canonical CSS tokens 1-to-1 dari docs/design.md §15.3
  types/
    domain.ts                         # Seluruh entity, status enums, role/permission types, API envelope types
  lib/
    api/                              # Typed API client identik kontrak PRD §18.2 (public, guest, admin, super, auth, documents)
    engine/
      db.ts                           # Persistence manager (localStorage v1 + BroadcastChannel multi-tab sync + reactive subscriber)
      blob-store.ts                   # IndexedDB storage untuk file PDF/foto upload + generator dokumen simulasi awal
      seed.ts                         # Synthetic seed dataset deterministik (2 fakultas, 4 gedung, 8 ruangan, 6 akun, 15+ pengajuan)
      auth.ts                         # Salted SHA-256 hashing (Web Crypto), admin session cookie, 128-bit guest token, single-use activation token, rate limiter
      state-machine.ts                # Aturan transisi PRD §4.2, expected_version (409), idempotency cache, conflict recalculation, derived past-time
      availability.ts                 # Rule-based interval [start, end) WIB, buffer, opening hours, capacity & amenities validation
      optimizer.ts                    # Deterministic constraint solver (async job QUEUED→RUNNING→SUCCEEDED/NO_SOLUTION/STALE)
      recovery.ts                     # Kalkulasi document_impact (KEEP/REVIEW/REPLACE), approval_impact, & cross-unit rerouting
      audit.ts                        # Pencatatan audit log immutable & PII redaction
      test-hooks.ts                   # Programmatic QA/DevTools hooks (resetSeed, injectFault untuk T20/T44/T50/T57; tidak diekspos sebagai UI)
    ui/
      status-map.ts                   # Exhaustive mapping 24 status enum + fallback unknown + priority card resolver
      date-time.ts                    # Formatter WIB (Asia/Jakarta), DD MMM YYYY, HH.mm–HH.mm WIB, interval helpers
      permissions.ts                  # UI capability helper (hanya untuk visibilitas; engine tetap memverifikasi setiap request)
      validators.ts                   # Validasi form sisi klien selaras dengan policy engine
  components/
    ui/                               # Button, IconButton, TextInput, Textarea, Select, Checkbox, Switch, DateTimePicker, NumberInput, FileUpload, SearchInput, Tabs, FilterChip, Tooltip, Card, KPICard, StatusBadge, ConflictBadge, AlertBanner, Breadcrumb, Stepper, Timeline, KeyValueList, DocumentCard, DataTable, Pagination, EmptyState, ErrorState, Skeleton
    motion/                           # MotionProvider, PageEnter, StepTransition, PanelPresence, DrawerMotion, DialogMotion
    overlays/                         # OverlayHost (non-stacking Radix + Motion manager) + implementasi seluruh 38 pola modal/drawer + ToastHost
    shell/                            # PublicNavbar, PublicFooter, AdminSidebar, AdminTopbar, ScopeSelector, MobileNavDrawer, MobileFilterDrawer
    facilities/                       # FacilityCard, FacilityCatalog, FacilityDetailView, BuildingMasterWorkspace, RoomMasterWorkspace, RoomRulesEditor, GeometricFacilityPlaceholder
    calendar/                         # CalendarWorkspace (Day/Week/Month + Mobile Agenda + Legend + WIB indicator)
    applications/                     # BookingWizard (5 step + sticky summary), TrackingLookup, PrivateDetailView, RevisionForm, SubmitBuildingView, RecoveryComparisonView, ProofDocumentsView, AdminInboxTable, AdminApplicationDetail
    conflicts/                        # ConflictGroupList, OptimizerWorkspace (overlap timeline, candidate controls, job progress, allocation results, offer history)
    super/                            # AccountsManager, UnitsManager, AssignmentsManager, GlobalConfigManager, AuditLogViewer, GlobalDirectoryView
```

### 5.2 Lapisan Engine & Kontrak API (`src/lib/api/` + `src/lib/engine/`)

Seluruh UI memanggil fungsi asinkron ter-type di `src/lib/api/` yang meniru perilaku HTTP server nyata (termasuk simulasi latensi tipis terukur `120–240ms` agar skeleton/loading state terverifikasi alami tanpa memperlambat interaksi):

1. **Envelope & Error Mapping Seragam (PRD §18.2):**
   - List: `{ items, page, page_size, total, filters }`
   - Detail: `{ data, version, allowed_actions }`
   - Error terstruktur (`ApiError`): `{ status: 400|401|403|404|409|422|429|500, code, message, field_errors?, correlation_id?, retry_after? }`
2. **Persistence & Multi-Tab Sync:**
   - State relasional disimpan di `localStorage` pada key `alurruang:db:v1` (dengan `schema_version` agar migrasi aman). Saat browser pertama kali membuka aplikasi, `seed.ts` mengisi dataset sintetis lengkap secara deterministik.
   - Setiap mutasi memancarkan pesan `BroadcastChannel('alurruang-sync')` sehingga jika pengguna membuka Portal Pemohon di Tab 1 dan Dashboard Ditmawa/LOGAS di Tab 2, perubahan data (termasuk benturan versi 409!) langsung tercermin nyata.
   - File upload (PDF surat/proposal/bukti ACC & foto JPG/PNG/WebP ruangan) disimpan sebagai `Blob` asli di `IndexedDB` (`alurruang-files-v1`) dan diakses melalui token akses temporer berbatas waktu (simulasi signed short-lived URL) yang diverifikasi hak aksesnya sebelum memanggil `URL.createObjectURL`. Untuk dokumen bawaan seed, engine men-generate PDF/SVG simulasi ringan di `IndexedDB` saat inisialisasi agar preview dokumen (M01) dan unduh selalu berfungsi penuh.
3. **Auth, Sesi & Privasi Ketat:**
   - **Admin Session:** Login di `/admin/login` memverifikasi email & password (hash SHA-256 + salt) terhadap tabel akun di engine. Sesi admin disimpan dengan token sesi di cookie (`alurruang_admin_session`, `Path=/; SameSite=Lax`) dan dicatat di engine. Setiap request admin memvalidasi sesi, status akun aktif, role, dan scope (`building_ids` / `faculty_ids` / `manage_public_buildings`). Pencabutan akses atau pergantian role langsung menginvalidasi sesi terkait.
   - **Route Guard:** `src/middleware.ts` memeriksa keberadaan cookie sesi untuk `/admin/*` (kecuali `/admin/login` dan `/admin/aktivasi`), sedangkan Protected Admin Layout + Engine Guard memverifikasi role dan scope secara penuh → mengarahkan ke `/admin/login?next=<safe_internal_path>`, role dashboard yang benar (`/admin`), atau `/403` jika melanggar role/scope. Parameter `next` divalidasi hanya menerima path internal (menolak URL eksternal).
   - **Guest Access Tanpa Akun:**
     - Pencarian di `/lacak` menjalankan `POST`-style lookup dengan *exact normalized match* (`trim().toLowerCase()`) atas `Nama Pemohon` + `Nama Event` (tanpa autocomplete, tanpa PII di query URL). Hasil tunggal hanya mengembalikan ringkasan status minimal ke sesi tracking sementara (`sessionStorage`); hasil ganda menyembunyikan daftar dan langsung meminta kode akses privat; rate limit `429` aktif jika percobaan gagal melebihi ambang dalam jendela waktu singkat.
     - Pembuatan pengajuan menghasilkan nomor referensi non-secret (mis. `AR-2026-XXXX`) dan **kode akses privat** acak 128-bit (ditampilkan sekali di halaman sukses `/pengajuan/berhasil` dalam format mudah salin, disimpan dalam bentuk hash SHA-256 di engine).
     - Membuka tautan privat `/pengajuan/[id]#access=<token>` (memakai hash fragment agar tidak bocor di referrer/query log) atau memasukkan kode di modal verifikasi (M05) menukarkannya menjadi sesi guest untuk satu pengajuan tersebut di `sessionStorage`, lalu membersihkan URL seketika via `window.history.replaceState`.
   - **Aktivasi Akun Sekali Pakai:** Super Admin membuat/reset akun melalui modal M26 → engine menghasilkan token sekali pakai dan menampilkannya satu kali di panel salin aman → membuka `/admin/aktivasi#token=<token>` memvalidasi token, mengizinkan set password baru, menghanguskan token, dan membersihkan URL.
4. **Concurrency, Atomicity & State Machine:**
   - Setiap record penting memiliki `version: number`. Semua mutasi wajib mengirim `expected_version`; ketidakcocokan mengembalikan `409 STALE_VERSION` dengan delta aman → UI menampilkan M20 dan memuat ulang data tanpa auto-retry.
   - Mutasi submit & konfirmasi menerima `idempotency_key`; klik ganda/retry tidak pernah membuat pengajuan atau booking duplikat.
   - Konfirmasi booking LOGAS (M13), persetujuan atomik Fakultas (M14), tambah blokir (M15), dan jadwal eksternal (M24) menjalankan pemeriksaan overlap atomik terhadap seluruh fixed occupancy (`CONFIRMED`, `BLOCK`, `EXTERNAL`) + buffer policy. Jika gagal pada Fakultas, baik `letter_status` maupun `booking_status` tidak berubah (zero partial update).
   - Setelah setiap mutasi slot/pengajuan, engine menghitung ulang `conflict_state` untuk semua pengajuan aktif terdampak dan memperbarui `ConflictGroup` secara otomatis.
   - **Programmatic QA & Fault-Injection Hooks (`src/lib/engine/test-hooks.ts`):** Karena UI 100% bebas kontrol demo (termasuk bagian *Mode Demo* di `/admin/super/konfigurasi` yang murni read-only), reset state (`localStorage` + `IndexedDB`) dan simulasi kendala non-organik (network error/timeout saat submit untuk T44, optimizer `UNKNOWN`/timeout/gagal untuk T20, unavailable counter/availability untuk T50, dan katalog kosong untuk T57) disediakan hanya melalui modul terprogram dan global console handle `window.__alurRuangQA` (hanya untuk tes otomatis & DevTools QA, tanpa tombol UI apa pun).
5. **Deterministic Optimizer Solver (`src/lib/engine/optimizer.ts`):**
   - Tidak memalsukan hasil. Saat admin menjalankan M32, engine membuat job `QUEUED` → transisi `RUNNING` (durasi simulasi realistis `1.2–2.2s` sesuai jumlah kandidat) → menghitung alokasi valid secara deterministik dengan *backtracking / branch-and-bound* ringan di atas grid 30 menit:
     - Memeriksa semua *hard constraints*: kapasitas ruang ≥ jumlah peserta, semua `required_amenities` terpenuhi, seluruh interval berada di dalam jam operasional hari tersebut, tidak bertabrakan dengan fixed occupancy (+ buffer) maupun alokasi hasil lain, menghormati `time_flexible` + rentang waktu dan `room_flexible` + kandidat ruangan, dan dibatasi pada ruang dalam scope admin.
     - Memisahkan tegas permintaan pra-submit tahap kedua pada LOGAS (hanya tampil sebagai agregat anonim, tidak pernah ikut dialokasikan/ditawari).
     - Menggunakan objektif leksikografis: (1) maksimalkan jumlah kegiatan teralokasi (mempertimbangkan urutan prioritas resmi jika diaktifkan di konfigurasi global), (2) minimalkan perubahan ruangan dan jarak pergeseran waktu dari permintaan awal.
     - Menghasilkan status nyata: `OPTIMAL`, `FEASIBLE`, atau `INFEASIBLE` (plus daftar `unallocated` lengkap dengan alasan constraint spesifik yang dilanggar, mis. *"Kapasitas ruang kandidat tidak mencukupi (butuh 500 orang)"* atau *"Jadwal terkunci tanpa fleksibilitas waktu/ruangan"*).
     - Memvalidasi `input_version` saat admin mengirim penawaran (M18) maupun saat pemohon menerapkan alternatif (M19).

---

## 6. Dual-Mode Modal/Drawer & 60-Route Architecture

Untuk memenuhi **batasan #5 (semua 60 halaman & kasus ada)** sekaligus **batasan #13 (manfaatkan popup/modal agar tidak semua interaksi pindah halaman)** secara harmonis:

### 6.1 Centralized Non-Stacking Overlay System
- Satu `OverlayHost` berbasis Radix UI Dialog + Motion `AnimatePresence` mengelola seluruh **38 pola modal & drawer PRD**.
- **Aturan Anti-Stacking:** Tidak pernah ada dua modal bertumpuk. Transisi antar-overlay (mis. dari Detail Event Kalender M16 → Edit Blokir M15 / Hapus M17, dari Alternatif Manual M33 → Kirim Penawaran M18, dari Verifikasi Akses M05 → Bantuan M06) mengganti panel aktif secara mulus sambil menjaga *return state* dan fokus awal.
- **Responsif:** Dialog pendek tampil terpusat (lebar `XS 360px` sampai `XL 960px`, `max-height: 85dvh`, sticky footer); dialog panjang/form di mobile (`≤639px`) otomatis menjadi *full-screen sheet* dengan tombol aksi sticky dan `env(safe-area-inset-bottom)`.

### 6.2 Peta Penggunaan Modal/Drawer vs Halaman Penuh

| Kategori Interaksi | Perilaku Saat Dipicu dari Dalam Aplikasi (Modal-First) | Route Penuh Tetap Aktif (Deep-Link / Refresh) |
|---|---|---|
| **38 Aksi & Guard PRD** (keputusan ACC/revisi/tolak/konfirmasi, blokir, eksternal, preview dokumen, verifikasi kode, pembatalan, dirty/stale guard, optimizer setup, alternatif manual, kirim offer, CRUD akun/unit/assignment/master, detail audit, ubah sandi, logout, reissue akses) | Selalu dibuka sebagai **Modal / Drawer** di halaman aktif tanpa meninggalkan konteks/filter. | — (memang non-route sesuai PRD §14) |
| **Master Gedung, Ruangan & Aturan (LOGAS & Fakultas)** | Tombol *Tambah Gedung*, *Edit Gedung*, *Tambah Ruangan*, *Edit Ruangan*, dan *Atur Jam & Syarat* dari tabel daftar membuka **Slide-over Drawer lebar (`720px`)** di kanan lengkap dengan dirty guard (M23) & opsi *"Buka di halaman penuh"*. | `/admin/{logas\|fakultas}/gedung/baru`, `/gedung/[id]`, `/ruangan/baru`, `/ruangan/[id]`, `/ruangan/[id]/aturan` tetap merender komponen yang sama secara penuh. |
| **Quick-View Fasilitas & Referensi** | Dari katalog publik atau direktori admin, tersedia preview cepat lewat **Modal/Drawer** (M28 / quick preview) sebelum masuk detail penuh; klik slot kalender publik membuka modal M04. | `/fasilitas/[slug]` dan `/kalender` tetap berfungsi penuh. |
| **Alur Panjang Bertahap & Fokus Tinggi** (Wizard 5 langkah, Detail Privat Pemohon, Revisi, Submit Gedung, Daftar Alternatif, Pemulihan Before/After, Bukti & Dokumen, Detail Pengajuan Admin, Workspace Optimasi Konflik) | Tetap menggunakan **Halaman Penuh** agar ruang baca, perbandingan side-by-side, stepper, dan tab detail lega dan tidak sesak, sementara seluruh konfirmasi/preview/upload di dalamnya menggunakan **Modal**. | Seluruh 60 route PRD tersedia 100% tanpa kecuali. |

### 6.3 Penanda PRD (Batasan #14)
- **Dilarang keras** menampilkan kode seperti `P01`, `D03`, `L11`, `F03`, `S06`, `A01`, `X01`, `M08`, `B04` di teks UI, badge, heading, tombol, atau placeholder mana pun.
- Setiap file halaman dan komponen modal wajib menyertakan komentar terstruktur di baris atasnya, misalnya:
  `// PRD Ref: P09 — Detail Privat & Tracking (/pengajuan/[id])`
  `// PRD Ref: M13 — Konfirmasi Booking Umum (LOGAS/ASUS)`

---

## 7. Design System, Motion & Responsive Rules

Seluruh implementasi visual mengikuti `docs/design.md` tanpa penyimpangan:

1. **Token Kanonis (`src/styles/tokens.css`):** Menggunakan persis seluruh CSS custom properties di `docs/design.md` §15.3 (brand Teal `#0F766E`–`#042F2E`, Slate `#F8FAFC`–`#0F172A`, semantic tokens `success`, `warning`, `danger`, `info`, `neutral`, `revision`, `offer`, `unavailable`, spacing 4px grid, radius `4px–28px`, elevation `shadow-0..3`, z-index `20–100`, durasi & kurva motion). Tailwind CSS dikonfigurasi merujuk ke variabel CSS ini — zero duplikasi hex acak di komponen.
2. **Tipografi:** `Plus Jakarta Sans` (500–800) untuk brand & heading, `Inter` (400–700) untuk body/form/tabel, `System Monospace` untuk kode referensi/audit, dimuat via `next/font/google` dengan `display: swap`. Angka, kapasitas, jam, dan KPI memakai `tabular-nums`.
3. **Pembeda Status Eksplisit:**
   - `letter_status: APPROVED` → **Info Biru** (`#EFF6FF` / `#1D4ED8`) + ikon `FileCheck` + label *"Surat disetujui"*.
   - `booking_status: CONFIRMED` → **Success Hijau** (`#ECFDF5` / `#166534`) + ikon `CalendarCheck` + label *"Booking terkonfirmasi"*.
   - Tidak ada status yang hanya mengandalkan warna; fallback unknown enum merender badge netral *"Status belum diketahui"* dan menonaktifkan aksi mutasi.
4. **Glassmorphism Terkendali:** Hanya pada sticky public navbar (`rgba(255,255,255,.92)`, `blur(16px)` di desktop `≥768px`), hero availability preview card (`rgba(255,255,255,.86)`), topbar admin ringan (opsional), dan modal backdrop (`rgba(15,23,42,.48)`, `blur(3px)`). Seluruh data table, form, kalender, dan body dialog memakai surface solid `#FFFFFF`. Menyertakan fallback solid untuk mobile & `prefers-reduced-transparency`.
5. **Animasi Masuk & Keluar (`motion/react`):**
   - Root dibungkus `<MotionConfig reducedMotion="user">` + `useReducedMotion()` pada seluruh komponen animasi.
   - `PageEnter` di `(public)/template.tsx` (fade + `y: 8px`, `220ms`, ease `[0.16, 1, 0.3, 1]`) dan `admin/(protected)/template.tsx` (fade `150ms`, tanpa slide besar). Tidak menaruh `key={pathname}` di root layout agar sidebar/navbar tetap stabil.
   - `AnimatePresence mode="wait"` untuk transisi langkah wizard (arah kiri/kanan `x: ±12px`, `180ms` masuk / `120ms` keluar), pergantian tab/panel lokal (`fade + y: 6px`), modal/drawer (`scale: 0.98 + y: 8px` / slide sheet `260ms`), accordion (`height: auto`, `180ms`), toast, dan crossfade grid kalender (`120ms`).
   - Dilarang: animasi memantul (*bounce*) pada dialog keputusan, stagger per baris tabel, animasi tak terbatas yang mengganggu, atau menahan error/redirect otorisasi demi animasi.
6. **Responsive Auto-Layout (`320px–1920px`):**
   - Navbar publik penuh mulai `1200px`; `<1200px` menampilkan logo + CTA ringkas + hamburger `44px` membuka drawer kanan (M30).
   - Sidebar admin desktop `248px` (dapat diperkecil `72px` dengan tooltip & aria-label, preferensi disimpan lokal); `<1024px` berubah menjadi drawer kiri (M30).
   - Tabel admin berubah menjadi **stacked card list** di `<768px` (kecuali Audit Log yang menyediakan horizontal scroll terkontrol + kolom referensi lengket + modal detail M37).
   - Kalender default **Minggu** di desktop dan **Hari/Agenda** di mobile, lengkap dengan mode Bulan & legenda teks.
   - Seluruh grid/flex memakai `min-width: 0` dan `overflow-wrap: anywhere` untuk nama event/file panjang.
7. **Standar Kualitas `impeccable` + `antislop`:**
   - Permukaan publik beranda memakai mode **Persuade** (hierarki editorial bersih, ilustrasi geometris denah ruang yang jujur, hero preview hidup dari data katalog aktual).
   - Permukaan dashboard, kalender, wizard, dan optimizer memakai mode **Operate** (presisi tinggi, pemindaian cepat, kepadatan seimbang, zero dekorasi mengganggu).
   - Permukaan panduan & privasi memakai mode **Read** (lebar baca `max 720px`, TOC terstruktur, tipografi nyaman).

---

## 8. Synthetic Seed Dataset & Skenario Pengujian Lengkap

Saat pertama dibuka, engine mengisi dataset sintetis yang terisolasi dan berlabel `Simulasi` di footer/privasi (tidak menggunakan identitas atau foto kampus sungguhan). Daftar akun & kode akses awal dicatat hanya di `docs/seed-credentials.md` (tidak tampil sebagai shortcut di UI):

### 8.1 Unit & Akun Petugas (6 Akun Aktif + 1 Akun Menunggu Aktivasi)
- **Unit Pusat:** Ditmawa (`UNIT-DITMAWA`), LOGAS/ASUS (`UNIT-LOGAS`).
- **Fakultas:** Fakultas Informatika (`UNIT-FIF`), Fakultas Ekonomi dan Bisnis (`UNIT-FEB`).
- **Akun:**
  1. `SUPER_ADMIN` — pengelola konfigurasi & audit global.
  2. `DITMAWA` — peninjau surat fasilitas umum.
  3. `LOGAS` (Koordinator, `manage_public_buildings: true`) — ditugaskan ke **Gedung Serba Guna (GSG)** & **Gedung Auditorium**.
  4. `LOGAS` (Petugas Gedung, `manage_public_buildings: false`) — ditugaskan hanya ke **Gedung Serba Guna (GSG)** (menguji batasan tambah gedung & guard 403 lintas gedung).
  5. `FACULTY` (FIF) — ditugaskan ke Fakultas Informatika.
  6. `FACULTY` (FEB) — ditugaskan ke Fakultas Ekonomi dan Bisnis (menguji isolasi lintas fakultas).
  7. `LOGAS` (Status `INVITED`) — memiliki token aktivasi sekali pakai siap uji di `/admin/aktivasi`.

### 8.2 Master Fasilitas (5 Gedung, 9 Ruangan)
- **Umum — Gedung Serba Guna (GSG):** *Aula Utama GSG* (500 orang, aktif), *Ruang Rapat GSG* (40 orang, aktif).
- **Umum — Gedung Auditorium:** *Auditorium Utama* (300 orang, aktif), *Ruang Seminar Auditorium A* (80 orang, aktif), *Ruang Seminar Auditorium B* (60 orang, aktif).
- **Umum — Gedung Serbaguna Barat (Tanpa Pengelola):** sengaja belum memiliki assignment admin agar tab *"Gedung Tanpa Pengelola"* di Super Admin S04 & S07 hidup sejak awal.
- **Fakultas FIF — Gedung Fakultas Informatika:** *Lab Multimedia FIF* (45 orang, aktif), *Ruang Diskusi FIF* (30 orang, aktif), *Ruang Studio FIF* (25 orang, draft/nonaktif — menguji guard nonaktif).
- **Fakultas FEB — Gedung Fakultas Ekonomi & Bisnis:** *Aula Mini FEB* (120 orang, aktif), *Ruang Seminar FEB* (60 orang, aktif).

### 8.3 Pengajuan & Jadwal Awal (Mencakup Semua 24 Status & 12 Alur)
Minimal 15 pengajuan sintetis yang mencakup seluruh kondisi PRD:
1. Umum `PENDING_REVIEW` + `NOT_SUBMITTED` (siap ACC/revisi/tolak di Ditmawa).
2. Umum `REVISION_REQUIRED` + `NOT_SUBMITTED` dengan catatan publik & daftar field diminta (siap uji revisi pemohon).
3. Umum `APPROVED` + `NOT_SUBMITTED` (siap uji tombol *"Ajukan ke Pengelola Gedung"* tanpa input ulang).
4. Umum `APPROVED` + `PENDING` di GSG (siap uji konfirmasi booking LOGAS).
5. Umum `APPROVED` + `CONFIRMED` di Auditorium (siap uji bukti peminjaman & permintaan pembatalan).
6. Umum `APPROVED` + `CONFIRMED` + `CANCELLATION_REQUESTED` di GSG (siap uji keputusan pembatalan LOGAS).
7. Umum `REJECTED` (`CLOSED`) oleh Ditmawa.
8. Umum `APPROVED` (historis) + booking `REJECTED` (`CLOSED`) oleh LOGAS.
9. Umum `CONFIRMED` pada tanggal lampau (menguji status derived *"Waktu peminjaman berakhir"*).
10. **Skenario Konflik 5 Event di Aula Utama GSG** (sesuai PRD §16.4):
    - Event A sudah `CONFIRMED` (fixed obstacle).
    - Event B (`APPROVED` + `PENDING`, fleksibel ruangan) → siap dialokasikan optimizer ke Auditorium/Seminar yang memenuhi syarat.
    - Event C (`APPROVED` + `PENDING`, fleksibel waktu) → siap dialokasikan optimizer ke jam lain di GSG.
    - Event D (`APPROVED` + `PENDING`, kaku tanpa fleksibilitas & kapasitas 480) → menghasilkan status *unallocated* jujur dengan alasan constraint.
    - Event E (`PENDING_REVIEW` + `NOT_SUBMITTED`, pra-submit gedung) → muncul di LOGAS **hanya sebagai angka agregat anonim** (tidak dapat dilihat identitasnya maupun ditawari oleh LOGAS).
11. Pengajuan dengan **penawaran alternatif aktif (`OPEN`)** dan satu **penawaran kedaluwarsa (`EXPIRED`)** (siap uji halaman Alternatif & Pemulihan).
12. Pengajuan Fakultas FIF `PENDING_REVIEW` + `PENDING` (siap uji ACC & konfirmasi atomik 1 klik).
13. Dua pengajuan Fakultas FIF yang bentrok jam sama di *Lab Multimedia FIF* (siap uji Konflik & Optimizer Fakultas).
14. Pengajuan Fakultas FEB `CONFIRMED` (menguji isolasi data FIF vs FEB).
15. **Pasangan Duplikat Nama Pemohon + Nama Event** identik pada dua pengajuan berbeda (menguji proteksi privasi multi-hasil di `/lacak/hasil`).
16. **Jadwal Blokir Maintenance** & **Booking Eksternal (`EXTERNAL`)** di kalender GSG dan FIF + entri awal **Audit Log**.

---

## 9. Verification Strategy (Definition of Done)

Sebelum proyek dinyatakan selesai, seluruh verifikasi berikut wajib lulus:
1. **Static & Build Checks:** `npm run lint`, `tsc --noEmit` (strict TypeScript), dan `npm run build` sukses tanpa error.
2. **Functional Matrix (PRD T01–T60):** Seluruh skenario kunci diverifikasi pada runtime nyata — jalur umum 2 tahap, jalur fakultas 1 tahap atomik, revisi & invalidasi ACC material, konflik & solver optimizer (feasible/partial/no-solution), recovery & reroute lintas unit, blokir & eksternal, pembatalan, tracking anonim & kode privat, guard 401/403/404/409, dan audit log.
3. **UI/UX & Design Gate (`design.md` DS01–DS30 + `impeccable`):**
   - Verifikasi visual & fungsional di viewport **360px (mobile), 768px (tablet), dan 1440px (desktop)** — zero horizontal page overflow.
   - Uji kontras WCAG AA, navigasi keyboard penuh (Tab, Enter, Escape, focus trap/restore pada modal/drawer), dan mode `prefers-reduced-motion`.
   - Pemeriksaan otomatis/grep memastikan **0 kemunculan kode penanda PRD** (`P01`–`P16`, `D01`–`D06`, `L01`–`L12`, `F01`–`F12`, `S01`–`S07`, `M01`–`M38`, `B01`–`B12`) pada teks UI yang dirender.

---

## 10. What's Left to the Builder

Bagian berikut diserahkan kepada tahap `writing-plans` dan eksekusi implementasi tanpa perlu kembali menanyakan ke pengguna:
- Versi pasti paket npm (`next`, `react`, `tailwindcss`, `motion`, `@radix-ui/react-dialog`, `@radix-ui/react-tabs`, `@radix-ui/react-popover`, `lucide-react`, `zod`).
- Dekomposisi internal modul helper di bawah `src/lib/engine/` dan komponen UI atomik di bawah `src/components/ui/`.
- Desain aset SVG geometris placeholder ruangan yang sesuai arahan `docs/design.md` §1.2 (nuansa teal-slate bersih, bukan foto kampus palsu).
- Pembagian detail tugas per milestone dan skrip verifikasi otomatis dalam rencana implementasi.
