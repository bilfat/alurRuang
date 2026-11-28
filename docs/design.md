# AlurRuang — Design System & Frontend UI Specification

| Metadata | Nilai |
|---|---|
| File | `design.md` |
| Versi | 1.0 — proposed design baseline |
| Produk | AlurRuang · Si Gogo Power Ranger |
| Referensi | `prd-frontend.md` v1.0, 60 halaman, 38 modal, 12 proses bisnis |
| Stack target | Next.js App Router, TypeScript, CSS custom properties, Tailwind CSS (opsional), Motion for React (Framer Motion), primitive UI accessible |
| Bahasa UI | Indonesia; kode/token dalam bahasa Inggris |
| Status | Spesifikasi desain siap direview; bukan UI yang sudah diimplementasikan |

> **Aturan prioritas:** PRD menentukan kewenangan, route, field, state machine dan aturan bisnis; dokumen ini menentukan tampilan serta perilaku visual. Jika berbeda, jangan mengubah proses bisnis hanya demi visual; revisi dokumen bersama product owner. Semua contoh nama, angka, foto, status dan jadwal adalah fixture simulasi. Identitas visual ini adalah usulan independen, bukan identitas resmi Telkom University. Light theme adalah baseline MVP; dark theme tidak wajib.

## 0. Panduan penggunaan

- §1–6: identitas visual, palet, tipografi, grid, surface dan motion.
- §7–11: shell, navigasi, komponen, formulir, kalender dan state.
- §12–14: blueprint seluruh halaman PRD, registry overlay, serta flow visual.
- §15–19: implementasi Next.js, keamanan/aksesibilitas, responsive QA, handoff dan keputusan terbuka.
- Setiap desain Figma dan Storybook story gunakan nama komponen dan ID PRD; jangan membuat route atau role baru tanpa persetujuan.
- `MUST` = wajib untuk UI P0; `SHOULD` = default yang dapat disesuaikan setelah review; `MAY` = opsional. P1/P2 mengikuti PRD.

## 1. Creative direction

### 1.1 Konsep: Clear Space, Clear Flow

AlurRuang harus terasa seperti layanan kampus yang modern, tenang, terpercaya dan praktis. Visualnya bukan dashboard AI atau website dekoratif semata. Fokus pada tiga hal: mudah menemukan fasilitas, memahami proses surat/booking, dan menyelesaikan konflik tanpa bingung. Gunakan palet teal gelap dan biru slate dengan aksen aqua, ruang putih yang lega, tipografi bersih, radius lembut dan glassmorphism selektif.

| Prinsip | Implementasi | Hindari |
|---|---|---|
| Clear hierarchy | Judul tunggal, label pendek, satu primary CTA per konteks, next step terlihat | Banyak tombol warna kuat, badge dekoratif |
| Trust | Status eksplisit, waktu WIB, owner, data source, copy jujur | Klaim ACC instan, angka simulasi tanpa label |
| Calm glass | Frosted navbar, hero panel, overlay kecil; dashboard solid | Seluruh tabel transparan, blur bertumpuk |
| Useful motion | Transisi pendek, progress, feedback, orientasi | Bounce berlebihan, animasi menghambat input |
| Accessible first | Kontras AA, keyboard, reduced motion, pesan tidak hanya warna | Placeholder sebagai label, hover-only action |
| One design language | Public lebih ekspresif; dashboard lebih padat; token sama | Lima tema terpisah per role |

### 1.2 Identitas merek

- Wordmark `AlurRuang` (kapital A dan R), Plus Jakarta Sans 700, tracking -0.035em. Tidak menulis ALL CAPS. Ukuran navbar 20px, sidebar 18px, footer 20px.
- Usulan simbol: dua garis membentuk denah ruang dengan jalur masuk/keluar yang menyatu menjadi huruf A/R abstrak; rounded stroke. Ini arahan logo, bukan aset logo final. Sementara gunakan ikon `PanelsTopLeft`/`Building2` Lucide yang legal dan wordmark; jangan mengklaim logo kampus.
- Safe area sekitar simbol 0.5× tinggi simbol. Minimum simbol 24px, kombinasi 120px lebar. Logo pada putih memakai teal 700, pada teal gelap memakai putih; tidak pakai gradient pada teks kecil.
- Tone: lugas dan ramah. Public: “Ajukan peminjaman”, “Lacak pengajuan”; admin: “Setujui Surat”, “Konfirmasi Booking”. Tidak menulis “AI telah menentukan pemenang”. Gunakan bahasa konsisten `ruangan`, `fasilitas`, `pengajuan`, `surat`, `booking`.
- Foto katalog: foto fasilitas yang diizinkan, landscape 16:10 / 4:3, cropping object-fit cover, focal point konfigurabel, alt yang menjelaskan ruang. Jika tidak ada foto: placeholder ilustrasi geometris teal pucat + ikon gedung, bukan foto gedung yang dikarang. Jangan memakai gambar stok seolah foto kampus asli. Tidak ada video autoplay.

## 2. Color system

### 2.1 Palet brand (nilai sRGB)

| Token | HEX | Penggunaan |
|---|---|---|
| brand-50 | `#F0FDFA` | Tint hero dan active navigation |
| brand-100 | `#CCFBF1` | Surface aksen, dekoratif |
| brand-200 | `#99F6E4` | Ilustrasi, highlight dekoratif |
| brand-300 | `#5EEAD4` | Gradient dekoratif, bukan teks pada putih |
| brand-400 | `#2DD4BF` | Aksen visual non-teks |
| brand-500 | `#14B8A6` | Grafik aksen pada background sesuai kontras |
| brand-600 | `#0D9488` | Border dekoratif, icon besar pada putih jika lolos kontras |
| brand-700 | `#0F766E` | Primary CTA, link, active text |
| brand-800 | `#115E59` | Hover CTA, judul aksen |
| brand-900 | `#134E4A` | Pressed CTA, dark hero |
| brand-950 | `#042F2E` | Deep hero, footer alternatif |
| blue-50 | `#EFF6FF` | Info surface |
| blue-100 | `#DBEAFE` | Info subtle |
| blue-500 | `#3B82F6` | Grafik dekoratif |
| blue-700 | `#1D4ED8` | Info/link alternatif, focus |
| blue-900 | `#1E3A8A` | Info strong |
| slate-50 | `#F8FAFC` | Canvas utama |
| slate-100 | `#F1F5F9` | Hover surface |
| slate-200 | `#E2E8F0` | Divider non-interaktif |
| slate-300 | `#CBD5E1` | Border dekoratif |
| slate-400 | `#94A3B8` | Disabled dekoratif, bukan placeholder utama |
| slate-500 | `#64748B` | Muted text pada putih (periksa pairing lain) |
| slate-600 | `#475569` | Secondary text |
| slate-700 | `#334155` | Body strong / control border |
| slate-800 | `#1E293B` | Heading secondary |
| slate-900 | `#0F172A` | Heading/text utama |
| white | `#FFFFFF` | Surface / on-primary |

**Aturan:** token brand mentah tidak dipakai sebagai status. Brand-300–600 bukan warna teks body di atas putih. Warna identitas role hanya label teks dengan ikon; tidak mengganti sistem warna aksi. Warna teks utama slate-900, deskripsi slate-600, placeholder slate-600. Untuk kontrol input gunakan border `#64748B` agar batas kontrol tetap terlihat (jangan hanya slate-200). Divider antarcard boleh low-contrast karena bukan satu-satunya batas kontrol.

### 2.2 Semantic palette & state

| Token | Background | Foreground/icon | Border/pattern | Makna |
|---|---|---|---|---|
| success | `#ECFDF5` | `#166534` | `#16A34A` | Booking terkonfirmasi / tindakan sukses |
| warning | `#FFFBEB` | `#92400E` | `#B45309` | Pending, perlu perhatian, potensi konflik |
| danger | `#FEF2F2` | `#B91C1C` | `#B91C1C` | Ditolak, gagal, konflik fixed |
| info | `#EFF6FF` | `#1D4ED8` | `#2563EB` | Surat ACC, informasi tahap |
| neutral | `#F1F5F9` | `#475569` | `#64748B` | Belum diajukan, ditutup, arsip |
| revision | `#FFF7ED` | `#9A3412` | `#C2410C` | Perlu revisi |
| offer | `#F5F3FF` | `#6D28D9` | `#7C3AED` | Alternatif / rekomendasi, bukan approval |
| unavailable | `#E2E8F0` | `#334155` | `#64748B` + diagonal | Blokir/maintenance |

Untuk badge gunakan background + text semantic, label utuh dan ikon 14px. Border status tidak menggantikan label. Teks pada tombol filled: primary putih/brand-700; destructive putih/#B91C1C; success filled jarang (gunakan primary untuk aksi konfirmasi dengan label eksplisit). Jangan menggunakan dua warna hijau untuk “Surat disetujui” dan “Booking terkonfirmasi”; yang pertama informational biru, yang kedua success hijau.

### 2.3 Interactive colors

| Varian | Default (bg/text/border) | Hover | Pressed | Disabled |
|---|---|---|---|---|
| Primary | #0F766E/#FFF/transparent | #115E59 | #134E4A | #E2E8F0/#475569 |
| Secondary | #FFF/#334155/#64748B | #F1F5F9 | #E2E8F0 | #F1F5F9/#475569 |
| Ghost | transparent/#334155 | #F1F5F9 | #E2E8F0 | transparent/#475569 |
| Link | transparent/#0F766E | #115E59 + underline | #134E4A | #475569 (no action) |
| Danger | #B91C1C/#FFF | #991B1B | #7F1D1D | #E2E8F0/#475569 |
| Selected | #F0FDFA/#115E59/#0F766E | #CCFBF1 | #CCFBF1 | retain label + disabled explanation |
| Input | #FFF/#0F172A/#64748B | border #334155 | focus border #1D4ED8 | #F1F5F9/#475569 |

Focus-visible semua kontrol: outline 2px solid #1D4ED8, offset 3px pada light; di atas hero gelap outline putih offset 3px. Ring tidak hilang ketika border error; error icon/label tetap. Disabled jangan hanya menurunkan opacity ke 30%; teks penjelasan tetap terbaca. Read-only berbeda dari disabled: dapat fokus/copy jika relevan, label “Hanya baca”. Selection teks: #CCFBF1 dengan #134E4A.

### 2.4 Gradients, surface dan role

- Hero public light: `linear-gradient(135deg,#F0FDFA 0%,#F8FAFC 55%,#EFF6FF 100%)`; teks slate-900. Aksen radial aqua maksimal 18% opacity di luar area teks.
- Hero dark alternatif hanya untuk satu section landing: `linear-gradient(125deg,#042F2E,#134E4A 70%,#115E59)`; judul putih, body #E2E8F0; CTA putih dengan teks #115E59 atau primary dengan border putih; focus putih.
- Dashboard canvas slate-50; cards/table/modal white; border slate-200; sidebar putih, item aktif brand-50 dengan left marker 3px brand-700. Tidak memakai gradient pada tabel, badge atau form.
- Role labels: Ditmawa info (blue), LOGAS/ASUS warning (amber sebagai identitas **hanya** dengan teks role; badge status tetap terpisah), Fakultas offer (violet), Super Admin neutral. Gunakan teks role dan icon, bukan background seluruh dashboard.
- Grafik (jika P1 diaktifkan): series teal-700, blue-700, #6D28D9, #92400E, #475569; label/legend jelas, pola untuk seri tumpang tindih, tabel alternatif. Jangan menambah analitik durasi ACC. Colorblind review wajib.

## 3. Typography

### 3.1 Font families

| Family | Weight | Role | Fallback |
|---|---|---|---|
| Plus Jakarta Sans | 500, 600, 700, 800 | Brand, display, page title, heading | ui-sans-serif, system-ui, sans-serif |
| Inter | 400, 500, 600, 700 | Body, navigation, form, data table, badges | ui-sans-serif, system-ui, sans-serif |
| System monospace | 400, 500 | Reference code, audit ID (bukan paragraf) | ui-monospace, SFMono-Regular, Consolas, monospace |

Gunakan variable font bila tersedia, subset Latin untuk UI Indonesia. Load via `next/font` pada build (atau font lokal berlisensi yang tim sediakan), `display: swap`, preload hanya font yang dipakai. Tidak ada download font dari CDN saat runtime. Hindari font tipis 300, decorative typeface dan mixing 3 font utama. Gunakan `font-variant-numeric: tabular-nums` pada jam, KPI, kapasitas, tanggal dan angka tabel. Ref panjang wrap (`overflow-wrap:anywhere`), boleh monospace 13px.

### 3.2 Type scale (desktop / mobile)

| Token | Size px D/M | Line-height px D/M | Weight | Tracking | Penggunaan |
|---|---:|---:|---:|---|---|
| display | 56/36 | 64/44 | 800 | -0.045em | Hero P01, maksimal 2–3 baris |
| heading-1 | 40/30 | 48/38 | 700 | -0.035em | H1 public |
| page-title | 28/24 | 36/32 | 700 | -0.025em | Dashboard H1 |
| heading-2 | 28/24 | 36/32 | 700 | -0.025em | Section public |
| heading-3 | 22/20 | 30/28 | 700 | -0.02em | Card group, dialog title |
| heading-4 | 18/18 | 26/26 | 600 | -0.01em | Card title, subsection |
| lead | 18/16 | 28/26 | 400 | 0 | Hero description |
| body | 16/16 | 24/24 | 400 | 0 | Public prose, form values mobile |
| body-admin | 14/14 | 22/22 | 400 | 0 | Dashboard/table text |
| label | 14/14 | 20/20 | 600 | 0 | Field and control labels |
| button | 14/14 | 20/20 | 600 | 0 | Actions |
| small | 13/13 | 20/20 | 400/500 | 0 | Help, metadata |
| caption | 12/12 | 18/18 | 500 | 0 | Badge, timestamp, noncritical |
| kpi | 32/28 | 40/36 | 700 | -0.025em | Summary number |
| mono | 13/13 | 20/20 | 500 | 0 | Reference ID |

Semantic HTML h1/h2/h3 sesuai hierarchy, tidak memilih tag berdasarkan ukuran. Satu h1 per halaman; title modal h2 atau role dialog label. Paragraph max 65–75 karakter (~68ch), line break natural. Font size input 16px di mobile untuk menghindari auto zoom; body tidak lebih kecil dari 14px di admin. Required/error/helper min 13px. Jangan uppercase seluruh label; group sidebar boleh 12px dengan tracking 0.06em. Link dalam prose underlined. Browser zoom 200% harus tetap usable; jangan mengunci text scaling.

## 4. Layout, spacing, grid dan elevation

### 4.1 Spacing dan radius

Base unit 4px. Gunakan skala 0, 2, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80, 96. Gap icon-text 8; form label-field 6–8; field group 16–24; section form 32; card padding 20–24 public, 16–24 admin, 16 mobile. Antar-section public 64–96 desktop, 40–56 mobile. Dashboard page gap 24 desktop/16 mobile. Jangan memakai margin negatif untuk menutupi konten.

| Token | Nilai | Penggunaan |
|---|---|---|
| radius-xs | 4px | Small indicators |
| radius-sm | 6px | Table chip, keyboard hint |
| radius-md | 10px | Inputs, small buttons |
| radius-lg | 14px | Cards, filter bar |
| radius-xl | 20px | Modal, public hero card |
| radius-2xl | 28px | Hero section, large marketing panel |
| radius-full | 999px | Badge/avatar |
| shadow-0 | none | Dense table / sidebar |
| shadow-1 | 0 1px 2px rgba(15,23,42,.06), 0 4px 12px rgba(15,23,42,.04) | Cards |
| shadow-2 | 0 8px 24px rgba(15,23,42,.10) | Dropdown/popover |
| shadow-3 | 0 24px 64px rgba(15,23,42,.18) | Modal |

### 4.2 Breakpoints dan shell

| Width | Grid public | Padding public | Admin |
|---|---|---|---|
| 320–639 | 4 kolom, gutter 16 | 16 | Sidebar drawer, stack cards, table scroll/card list |
| 640–767 | 8 kolom, gutter 16 | 24 | Drawer, 2-column KPI jika muat |
| 768–1023 | 8 kolom, gutter 20 | 24–32 | Drawer, detail stacked atau 2 panel sesuai lebar |
| 1024–1279 | 12 kolom, gutter 24 | 32 | Sidebar 248 atau collapsed 72; content padding 24 |
| 1280–1535 | 12 kolom, gutter 24 | 32 | Sidebar 248, content max 1440, padding 32 |
| ≥1536 | 12 kolom, gutter 24 | 40 | Shell sama, content max 1600 untuk tabel/kalender lebar |

Public max-width 1200px; landing hero full-bleed background dengan isi max 1200px; form max 800px tanpa summary / 1120px dengan summary; prose 720px. Desktop admin topbar 64px, sidebar 248px; mobile topbar 64px, navbar public 72 desktop/64 mobile. Dashboard sticky sidebar (tinggi viewport, scroll internal), main scroll browser; jangan nested scroll kecuali calendar, table horizontal atau modal. `min-width:0` pada grid/flex. Safe area iOS via `env(safe-area-inset-bottom)` untuk action bar; `100dvh` dengan fallback. Sidebar/topbar/CTA sticky tidak menutupi focused fields (scroll-margin dan padding-bottom).

### 4.3 Layering

`base=0`, `sticky=20`, `nav=30`, `dropdown=40`, `drawerBackdrop=50`, `drawer=60`, `dialogBackdrop=70`, `dialog=80`, `toast=90`, `tooltip=100`. Modal di portal di luar transformed parent; tidak stacking modal. Drawer ditutup sebelum dialog; M23 dirty confirmation dapat mengganti drawer sebagai overlay tunggal dengan intent navigasi tersimpan. Toast tidak menjadi satu-satunya feedback, tidak menutup tombol dialog. Fokus modal selalu di dalam modal.

## 5. Glassmorphism dan visual effects

Glass adalah aksen, bukan theme seluruh produk. Jangan memakai blur di atas foto yang ramai tanpa opaque scrim. Teks dan border di atas glass harus diuji pada semua background yang memungkinkan.

| Surface | Fill | Blur | Border | Shadow | Fallback |
|---|---|---|---|---|---|
| Public sticky navbar | rgba(255,255,255,.92) | 16px | rgba(100,116,139,.20) bawah | shadow-1 saat scroll | #FFF |
| Hero availability preview | rgba(255,255,255,.86) | 16px | #E2E8F0 | shadow-2 | #FFF |
| Desktop admin topbar (opsional) | rgba(255,255,255,.96) | 8px | #E2E8F0 | none | #FFF |
| Popover non-critical (opsional) | rgba(255,255,255,.96) | 8px | #CBD5E1 | shadow-2 | #FFF |
| Modal backdrop | rgba(15,23,42,.48) | 3px | none | none | rgba(15,23,42,.60) |
| Modal body, input, table, calendar | #FFF | 0 | sesuai komponen | shadow-3 modal | sama |

At most satu area blur besar yang terlihat per shell dan satu overlay backdrop kecil saat modal aktif; hentikan animasi dekoratif ketika modal terbuka. Pada mobile dan prefers-reduced-transparency (jika didukung), gunakan solid fallback. Jangan menggerakkan blur, background filter, atau shadow besar setiap frame. Tidak ada noise texture di atas teks kecil. Glass layer tidak boleh menahan klik (`pointer-events:none` untuk dekorasi) dan harus `aria-hidden` jika murni dekoratif.

```css
.glass-nav { background: #fff; border-bottom: 1px solid var(--border-subtle); }
@supports (backdrop-filter: blur(16px)) or (-webkit-backdrop-filter: blur(16px)) {
  @media (min-width: 768px) {
    .glass-nav {
      background: rgb(255 255 255 / .92);
      backdrop-filter: blur(16px);
      -webkit-backdrop-filter: blur(16px);
    }
  }
}
@media (prefers-reduced-transparency: reduce), (forced-colors: active) {
  .glass-nav { background: Canvas; backdrop-filter: none; -webkit-backdrop-filter: none; }
}
```

## 6. Motion system — Next.js + Framer Motion

### 6.1 Motion tokens

| Token | Duration | Easing / transform | Kapan |
|---|---:|---|---|
| instant | 0ms | none | Reduced motion, urgent errors, initial secure state |
| micro | 120ms | ease-out | Hover/focus/press visual |
| fast | 160ms | [0.2,0.8,0.2,1] | Dropdown, badge, accordion kecil |
| enter | 220ms | [0.16,1,0.3,1] | Page section, modal content |
| exit | 150ms | [0.4,0,1,1] | Dismiss, konten keluar |
| sheet | 260ms | [0.16,1,0.3,1] | Drawer / bottom sheet |
| layout | 240ms | [0.2,0.8,0.2,1] | Small list reorder (non-critical) |
| stagger | 35ms | max 5 item, total delay ≤175ms | Landing preview, first-load non-critical cards |

Animasi opacity/transform (`y` 6–12px, `x` 12–24px, scale 0.98→1). Button hover warna + optional `y:-1` pada pointer fine; pressed scale .98 hanya non-destructive. No bounce pada dialog keputusan, no parallax, no infinite decorative animation, no entrance stagger pada setiap baris tabel, no hiding error/status behind delayed animation. Scroll reveal hanya landing sections di bawah fold, initial critical text terlihat tanpa JS. Skeleton shimmer 1.6s bila motion normal, static bila reduced. Spinner 16px dengan label “Memproses…”, jangan mengandalkan spinner saja.

### 6.2 Motion per interaction

| Interaction | Enter | Exit / completion | Focus / state |
|---|---|---|---|
| Public route | fade + y 8, 220ms | fade 150ms jika client boundary mendukung | Heading fokus setelah navigation yang disengaja; normal history scroll |
| Admin route | fade 140–180ms, tanpa slide besar | instant / fade 100ms | Shell persisten; filter tidak remount page |
| Wizard next/back | x 12/-12 + opacity 180ms | reverse direction 120ms | Fokus heading step / error pertama; scroll ke awal step |
| Modal | backdrop fade 150ms; panel scale .98 + y 8 220ms | panel 150ms | Trap focus; close restore; dialog primitive mengatur lifetime |
| Drawer | x -100%→0 atau y 100%→0, 260ms | 180ms | Body scroll lock, ESC, focus restore |
| Popover/dropdown | opacity + scale .98, 150ms | 100ms | Keyboard arrows; transform origin anchor |
| Accordion | height auto dengan overflow hidden + opacity, 180ms | 160ms | Jangan animasi height jika reduced; aria-expanded |
| Toast | y 8 + fade 160ms | fade 120ms | live region, tidak steal focus |
| Calendar view | crossfade 120ms pada area grid | no slide pada filter/pagination | Tetap posisi fokus tanggal, jangan animasi slot status |
| Upload progress | width/progress update ≤120ms | status inline | Progress server/network real, tidak fake 100% |
| Optimizer progress | phase text + determinate hanya jika ada data | result crossfade 160ms | no invented percent; no auto-select/apply |
| Status update | icon/text instant, highlight tint 300ms max | fade highlight | Announce status change; jangan animasi confirmed palsu |

### 6.3 Implementation guidance

Gunakan package modern `motion` dengan import `motion/react` (Motion for React, sebelumnya Framer Motion). Jika tim memilih package `framer-motion` yang sudah terpasang, gunakan import yang sesuai versi; jangan memasang dua runtime sekaligus. Verifikasi versi dengan lockfile tim. Server Components tetap default; hanya boundary interaktif `use client`. Gunakan `MotionConfig reducedMotion="user"` plus `useReducedMotion` untuk menghilangkan opacity/delay jika user memilih reduced motion. `AnimatePresence` untuk konten yang benar-benar dilepas pada satu client tree (wizard step, toast, panel), bukan trik untuk menjamin exit semua route App Router. `template.tsx` dapat dipakai untuk entrance segment; router navigation tidak menjamin exit page lama. Jangan menunda `router.push` untuk menunggu animasi, jangan freeze router/internal context. Exit full route opsional hanya jika pattern teruji dengan streaming, back/forward, loading/error dan auth; entrance-only merupakan fallback wajib.

```tsx
// components/motion/content-transition.tsx
'use client';
import { AnimatePresence, motion, MotionConfig, useReducedMotion } from 'motion/react';
import type { ReactNode } from 'react';

export function MotionProvider({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
export function StepTransition({ step, direction, children }: {
  step: number; direction: 1 | -1; children: ReactNode;
}) {
  const reduce = useReducedMotion();
  const enter = reduce ? { opacity: 1, x: 0 } : { opacity: 0, x: direction * 12 };
  const exit = reduce ? { opacity: 1, x: 0 } : { opacity: 0, x: direction * -12 };
  return (
    <AnimatePresence initial={false} mode="wait" custom={direction}>
      <motion.section key={step} initial={enter} animate={{ opacity: 1, x: 0 }}
        exit={exit} transition={{ duration: reduce ? 0 : .18, ease: [0.16, 1, 0.3, 1] }}>
        {children}
      </motion.section>
    </AnimatePresence>
  );
}
```

Contoh skeleton/step ini bukan implementasi final; letakkan form state di parent agar keyed step tidak menghapus input, gunakan callback focus setelah step mount, pastikan konten keluar tidak dapat disubmit ketika transisi, dan gunakan dynamic variants/custom jika arah exit harus mengikuti arah terbaru. Untuk dialog gunakan lifecycle primitive (misalnya Radix Dialog) bersama motion via `asChild`/presence yang kompatibel; jangan membiarkan overlay tak terlihat masih focusable. Reduced motion CSS: `scroll-behavior:auto`, nonessential animations `none`, transitions none, status masih update langsung. Jangan menonaktifkan spinner tanpa label alternatif.

## 7. Navigation & shell specifications

### 7.1 Public navbar dan footer

Navbar max-width 1200, logo kiri (symbol 28 + wordmark), middle menu `Beranda · Fasilitas · Kalender · Lacak Pengajuan · Panduan`, kanan `Ajukan Peminjaman` primary + `Login Petugas` ghost/link kecil bila muat. Gap menu 20 desktop. Active link underline 2px brand-700 atau pill brand-50 (pilih satu, gunakan konsisten), `aria-current=page`. Desktop full menu mulai 1200px agar tidak overflow; di bawahnya logo + CTA Ajukan (label singkat) + hamburger 44px. M30 mobile: slide-in kanan, max 360px/100vw, judul “Menu”, group nav dan footer link Login Petugas. Tidak ada user avatar, sign up, dashboard pemohon atau account dropdown publik. Navbar tetap tampil pada wizard, tetapi navigasi dirty harus melalui M23. Pada detail privat, active link Lacak Pengajuan; wizard Ajukan.

Footer solid #F1F5F9, border top, logo + deskripsi singkat, link Panduan, Privasi, Login Petugas, kontak jika terkonfigurasi, label “Prototipe / data simulasi” saat mode demo. Desktop 3 kolom, mobile stack. Jangan mengarang alamat/email/nomor telepon kampus, logo partner, testimoni atau statistik. Tautan eksternal diberi indikasi bila membuka tab baru.

### 7.2 Admin shell

Sidebar: white, border-right slate-200, fixed/sticky desktop; 248px expanded, 72px collapsed (icon + tooltip dan accessible label). Header logo, role chip, divider. Group label 12px, nav row min 44px, icon 20px stroke 1.8, text 14px medium; active brand-50 dengan 3px bar di kiri. Hover slate-100, focus-visible ring. Counter badge neutral (hanya actionable count server), skeleton saat belum tersedia; hide jika 0 atau tampil 0 dengan label jelas. Footer sidebar Profil dan Keluar (M07). Sidebar preference non-sensitive boleh disimpan, tidak menyimpan scope atau user data dalam preference. Mobile M30 drawer kiri, width min(320px, 90vw), hanya satu overlay. Tidak ada menu kosong yang disabled tanpa alasan.

Topbar: tinggi 64, breadcrumb / judul konteks kiri, scope selector dan avatar/initial kanan. Desktop breadcrumb max 3–4 item (collapse middle menjadi ellipsis yang dapat dibuka), mobile hanya back + page title. Avatar 36px berisi initial akun petugas, dropdown: nama/role, Profil A03, Keluar M07. Scope selector LOGAS gedung yang diizinkan, Fakultas unit aktif; tidak ada role switch. Role redirect A04 bukan dashboard baru. Saat switch scope, clear detail/selection dan cache scope lama, jalankan M23 bila dirty, skeleton untuk scope baru. Topbar tidak menampilkan global search, message atau notification bell yang tidak berfungsi.

### 7.3 Menu icon mapping (Lucide)

| Role | Grup | Label — icon (ID) |
|---|---|---|
| Ditmawa | Workspace | Overview — LayoutDashboard (D01); Pengajuan Surat — FileText (D02) |
| Ditmawa | Referensi | Kalender Umum — CalendarDays (D04); Direktori Fasilitas — Building2 (D05); Riwayat Keputusan — History (D06) |
| LOGAS/ASUS | Workspace | Overview — LayoutDashboard (L01); Pengajuan per Gedung — Inbox (L02) |
| LOGAS/ASUS | Fasilitas | Gedung — Building2 (L05); Ruangan — DoorOpen (L07); Kalender Booking — CalendarDays (L04) |
| LOGAS/ASUS | Penanganan | Konflik Jadwal — CalendarX2 (L10); Riwayat Peminjaman — History (L12) |
| Fakultas | Workspace | Overview — LayoutDashboard (F01); Pengajuan Fakultas — Inbox (F02) |
| Fakultas | Fasilitas | Gedung Fakultas — School (F05); Ruangan — DoorOpen (F07); Kalender Ruangan — CalendarDays (F04) |
| Fakultas | Penanganan | Konflik Jadwal — CalendarX2 (F10); Riwayat Peminjaman — History (F12) |
| Super Admin | Sistem | Overview Sistem — LayoutDashboard (S01); Akun Petugas — Users (S02); Unit & Fakultas — Network (S03); Hak Akses & Assignment — ShieldCheck (S04); Konfigurasi — Settings (S05); Audit Log — ScrollText (S06); Direktori Global — Building2 (S07) |
| Semua petugas | Akun | Profil — UserRound (A03); Keluar — LogOut (M07) |

Nama ikon merupakan rekomendasi; gunakan versi lucide-react yang terpasang dan substitusi icon ekuivalen jika export berbeda. Icon dekoratif `aria-hidden`, icon-only action wajib accessible name dan tooltip desktop. Stroke 1.8–2, ukuran 16 (inline), 20 (nav), 24 (large button), 32–48 (empty state). Jangan memakai emoji sebagai status operasional.

## 8. Component library

### 8.1 Komponen tindakan dan input

| Komponen | Anatomi dan ukuran | Behavior |
|---|---|---|
| Button | height 44 default, 48 large/CTA, 36 dense desktop (hit area ≥44 bila memungkinkan); padding 12–20; radius 10; gap 8; leading/trailing icon 18 | Primary/secondary/ghost/destructive/link; loading mempertahankan lebar, disabled mencegah duplicate; focus-visible; native button type sesuai konteks |
| IconButton | 44×44, icon 20, label dan tooltip | Jangan sebagai satu-satunya akses aksi kritis; `aria-label` spesifik seperti “Lihat pengajuan AR-…” |
| TextInput | label 14/20, control 44–48, padding 12, helper 13/20; border 1, radius 10 | default/hover/focus/error/disabled/readonly; error icon+message; `autocomplete` sesuai field; jangan hapus value saat gagal |
| Textarea | min-height 112, padding 12, resize vertical | counter jika ada limit backend; tidak truncate; validasi saat blur dan submit |
| Select / Combobox | 44; label; chevron; popup max-height 320, search bila daftar panjang | keyboard arrows, typeahead, selected check; clear jika opsional, no result/retry; filter unit server scoped |
| Checkbox/Radio | visual 20×20, hit target min 44, text label clickable | focus ring, checked icon/dot, mixed state hanya bulk selection yang sah (bukan bulk approval) |
| Switch | 40×24, thumb 18, label dan deskripsi | hanya setting boolean dengan makna on/off jelas; perubahan kritis tetap melalui save+M31; tidak auto-save jika berisiko |
| DatePicker / TimePicker | input 44, date grid 7×44 atau responsive, dropdown jam 44 | WIB eksplisit; format DD MMM YYYY, HH.mm; keyboard/manual entry; disable invalid dari policy server, loading unknown bukan available |
| NumberInput | 44, suffix satuan (orang/menit/jam) | numeric keyboard, min/max/step dari policy, error integer jika diperlukan; tidak auto-clamp diam-diam |
| FileUpload | dropzone min 144; dashed #64748B; icon UploadCloud 24; button Pilih File | file list dengan nama/size/type/version/progress, retry/remove/replace via M25; validasi format/size server; keyboard upload; drag optional |
| SearchInput | Search icon 18, clear button 44 | debounce 250–350ms untuk filter GET non-sensitif; Enter submit lookup privat P07 via POST, tidak live-search nama/event |
| Segmented control / Tabs | height 40/44; active indicator dan label; count opsional | ARIA tabs untuk panel, nav link untuk route; overflow scroll pada mobile dengan focus scroll; selected tidak hanya warna |
| FilterChip | 32 visual + target memadai, label + remove | remove reset query terkait, clear all tersedia, tidak memasukkan PII ke URL |
| Tooltip | max 240, text 12–13, dark solid #1E293B/white | delay ~250ms, dismiss Escape, tidak untuk informasi wajib atau mobile-only interaction |

Button labels diawali kata kerja dan spesifik: “Setujui Surat”, “Konfirmasi Booking”, “Ajukan ke Pengelola Gedung”. Bukan “OK” untuk keputusan penting. Tombol primary selalu sesuai tindakan berikutnya, tidak dua primary yang bersaing. Aksi destructive dipisah visual dan butuh alasan jika PRD mengharuskan. `disabled` tidak cukup untuk permission: sembunyikan action tanpa izin, tampilkan alasan bila action valid secara role tetapi state belum memenuhi syarat.

### 8.2 Komponen informasi

| Komponen | Spec visual | Behavior |
|---|---|---|
| FacilityCard | image 16:10, body padding 16/20, title 18, owner/type 13, icon capacity/amenities, status+CTA; border 1 radius 14 | satu link judul/card dan CTA terpisah yang valid (jangan nested anchor); hover translateY(-2) ringan; availability live hanya jika slot dipilih |
| SectionCard | white, radius 14, border slate-200, header title 18 + action kanan | collapsible hanya jika membantu, default informasi utama terbuka |
| KPICard | label 13, value 32, icon 20, optional caption; min-height 112 | count server, skeleton, error unknown; clickable jika tujuan filter nyata, tanpa fake trend |
| StatusBadge | inline flex, 12/18 semibold, icon 14, pad 4×8, full radius, max 2 lines | semantic color §2, label utuh, no click kecuali memang filter; text tidak dipotong |
| ConflictBadge | warning/danger icon CalendarX2 atau TriangleAlert | `POTENTIAL` vs `SLOT_UNAVAILABLE`, terpisah dari surat/booking |
| AlertBanner | icon 20, title 14 semibold, detail 14/22, action link; padding 16 radius 10 | warning persistent sampai resolved, error dengan retry; info tidak menutupi form |
| Breadcrumb | text 13/20, ChevronRight 14, current text weight 600 | link parent aman, return filters, wrap/truncate dengan title lengkap |
| Stepper | 5 steps P05, circle 28–32, connector 2px, label 13 | completed check, current ring, future neutral; mobile “Langkah n dari 5” + progress + label; tidak lompat ke future invalid |
| Timeline | vertical line 2px, marker 24, title 14, time 13, description 14 | show completed/active/future/error text; histori versi & keputusan immutable; newest/chronological order jelas |
| KeyValueList | label 13 slate-600, value 14 slate-900, row gap 12 | 2 col desktop/1 mobile, wrap long values; no placeholder fake data |
| DocumentCard | file icon 24, filename, type/size/version, status, preview/download buttons | private document only authorized; loading/error/fallback; no public raw URLs |
| EmptyState | icon 40 on slate-100, title 18, text 14, CTA max 1 | beda first-empty dan filter-empty; untuk no solution tulis keterbatasan, bukan ilustrasi sukses |
| Skeleton | gray blocks sesuai final layout, radius 6/10 | aria-hidden; parent aria-busy/status text; no fake count; motion optional |
| Toast | solid white, semantic icon, title+message, close 44; max 360, desktop kanan bawah/mobile atas atau bawah aman | sukses 5s, info 6s, warning/error lebih lama atau persistent inline; pause hover/focus; max 3; `role=status` success/info, alert untuk error penting |

### 8.3 Data table

- Container white radius 14 border #E2E8F0. Toolbar top padding 16: search, filters, date range, reset, optional permitted CTA. Header #F8FAFC, text 12–13 semibold, sort indicator and `aria-sort`; header 44, row 56 default/48 compact desktop. Cell horizontal pad 12–16, vertical 10–12. Hover #F8FAFC; selected (jika digunakan untuk optimizer) brand-50, checkbox explicit. No zebra unless dense audit readability tested.
- Column hierarchy: reference/event/room left aligned; time/status label; numerical values right aligned tabular; trailing Detail/ellipsis with explicit focusable control. Row clickable optional but not nested interactive; keyboard detail link mandatory. Long event name wraps max 2 lines in card; table can truncate with actual detail accessible. Do not hide status or action on mobile.
- Sticky header only if table scroll container deliberate; horizontal scroll hints/gradient at edges non-blocking. Mobile <768: compact stacked list/cards for inbox, directory and history; audit can horizontal-scroll with visible first column/row details. Show same information on detail; no parallel duplicate DOM announcements. Pagination bottom: “Menampilkan 1–20 dari 84”, size 10/20/50, prev/next; not infinite scroll. Keep filters in URL if non-sensitive, preserve filter on detail back.
- Loading initial skeleton 5 rows; refetch keep current data visually with loading indicator and disable stale destructive decisions; on scope change clear data immediately. Empty rows display EmptyState in table area; errors retry. No bulk approve/reject/cancel. Sorting/filtering server driven, not just current page client sort.

### 8.4 Calendar design system

Header `Kalender Fasilitas/Booking/Ruangan`, selected room/owner, date navigation Prev / Hari Ini / Next, month/year label, day/week/month switch, timezone WIB, legend. Public filters type/faculty/building/room; admin scope selector plus pending overlay where allowed. Default week desktop or day mobile (product choice), month overview counts and drilldown to day. Date/room query state non-sensitive. Grid time column 64px, weekdays min 120px, 30-minute visual increments only (actual slot granularity follows policy), row height 32 per half hour; mobile agenda/day default; pinch zoom not required. Time text 12–13, slot title 13 medium; min event target 44 or accessible agenda alternative. Now line only if actual current WIB relevant; show timezone.

| Slot | BG/foreground | Pattern/icon/label | Interaction |
|---|---|---|---|
| Available | #FFF / #475569 | circle outline, “Tersedia” | P04 M04 → P05; admin permission actions |
| Pending competition | #FFFBEB / #92400E | dashed #B45309 border, Clock, “Ada pengajuan (n)” | M02 warning, can submit if policy allows; no lock |
| Confirmed | #ECFDF5 / #166534 | solid #166534 stripe, CheckCircle, “Terpesan” | no new booking in same interval |
| Blocked/external | #E2E8F0 / #334155 | diagonal hatch + Lock, “Tidak tersedia” | public readonly; operator M16 authorized metadata |
| Slot unavailable / conflict | #FEF2F2 / #B91C1C | warning outline + alert, “Slot tidak tersedia” | alternative/recovery, no bypass |
| Unknown | #F1F5F9 / #475569 | skeleton/question, “Memuat” or “Belum diketahui” | no choose until validated |

Pending overlay may coexist with fixed booking in same cell: fixed occupancy takes precedence and pending count shown separate, never recolor confirmed as available. Public/unauthorized context never renders event/pemohon names or documents. Ditmawa calendar read-only. LOGAS pre-submit demand only aggregate; no actions on those records. Faculty scope only. No drag-and-drop changes to confirmed, no client optimistic confirmation; all blocking/confirm atomically server-validated. A slot ending 10.00 and another starting 10.00 do not overlap unless buffer policy. Calendar legend has text, not colors only; agenda view exposes same meaning in keyboard-friendly list. Sticky toolbar should not obscure focused cells.

## 9. Status visual language & workflow feedback

| Backend field | Enum | Visual token/icon | Label UI |
|---|---|---|---|
| letter_status | PENDING_REVIEW | warning/Clock | Surat sedang diperiksa |
| letter_status | REVISION_REQUIRED | revision/FilePenLine | Surat perlu revisi |
| letter_status | APPROVED | info/FileCheck | Surat disetujui |
| letter_status | REJECTED | danger/XCircle | Surat ditolak |
| booking_status | NOT_SUBMITTED | neutral/Circle | Belum diajukan ke gedung |
| booking_status | PENDING | warning/Clock | Menunggu konfirmasi peminjaman |
| booking_status | REVISION_REQUIRED | revision/FilePenLine | Peminjaman perlu revisi |
| booking_status | CONFIRMED | success/CalendarCheck | Booking terkonfirmasi |
| booking_status | REJECTED | danger/XCircle | Peminjaman ditolak |
| booking_status | CANCELLED | neutral/Ban | Booking dibatalkan |
| conflict_state | NONE | no badge or neutral/Check | Tidak ada konflik |
| conflict_state | POTENTIAL | warning/TriangleAlert | Ada permintaan bersaing |
| conflict_state | SLOT_UNAVAILABLE | danger/CalendarX2 | Slot asal tidak tersedia |
| cancellation_status | NONE | no badge | Tidak ada permintaan |
| cancellation_status | REQUESTED | warning/Clock | Pembatalan menunggu keputusan |
| cancellation_status | APPROVED | neutral/Ban | Pembatalan disetujui |
| cancellation_status | DENIED | info/Info | Pembatalan ditolak (cek booking) |
| request_lifecycle | ACTIVE | neutral/Circle | Aktif |
| request_lifecycle | CLOSED | neutral/Archive | Ditutup |
| offer_status | OPEN | offer/Sparkles (atau CalendarPlus) | Alternatif tersedia |
| offer_status | ACCEPTED | info/Check | Alternatif dipilih |
| offer_status | DECLINED | neutral/X | Tawaran ditolak |
| offer_status | EXPIRED | neutral/Clock | Tawaran kedaluwarsa |
| offer_status | INVALIDATED | neutral/AlertCircle | Tawaran tidak berlaku |

Mapping fallback unknown enum: neutral badge “Status belum diketahui”, retry, hide mutation sampai state validated. `CLOSED` bukan overwrite surat; status historis tampil. Jangan tampilkan badge `NONE` jika tidak menambah nilai. Gunakan tabular time dan timezone untuk expiry. Status ringkas publik mengikuti prioritas PRD §4.3, detail privat/admin selalu dua status (label Surat dan Booking terpisah) plus flag konflik/cancel. Confirmed bukan derived dari surat. Offer ACCEPTED bukan confirmation. Pada fakultas approve+confirmed satu aksi atomik, tidak menampilkan intermediate surat ACC bila gagal booking.

### 9.1 Next action panel

Panel card dengan heading “Langkah berikutnya”, text 14, status icon dan satu CTA sesuai server `allowed_actions`. Umum ACC + NOT_SUBMITTED: info blue, “Surat disetujui. Peminjaman belum dikonfirmasi.” CTA Ajukan ke Pengelola Gedung. Pending review: status dan timeline, tidak membuat fake ETA. Revisi: orange, instruksi reviewer publik dan CTA Perbaiki Pengajuan. Slot unavailable: red, CTA Lihat Alternatif apabila diizinkan. Potential: amber, copy “Ada permohonan lain untuk waktu ini. Slot belum dipesan.” Confirmed: green, CTA Lihat Bukti P14; cancel request tetap green booking + amber banner. Closed: neutral/danger alasan publik; CTA kembali katalog/ajukan baru. No alternative: “Belum ada alternatif yang memenuhi kebutuhan”, opsi refresh/ubah preferensi yang diizinkan; tidak menjanjikan semua event mendapat slot.

## 10. Form, upload, accessibility dan validation interaction

- Form anatomy: title + deskripsi singkat, label visible, required `*` dengan legenda “* Wajib diisi”, helper text dan unit, field, error text. Group pakai fieldset/legend untuk radio/checkbox. Validation blur/Next/submit; hindari error merah saat baru fokus. Submit invalid fokus summary atau field pertama, `aria-invalid`, `aria-describedby`. Scroll margin top sesuai navbar. Desktop two columns hanya untuk field pendek yang berkaitan (tanggal, jam, kapasitas); nama event/deskripsi/alasan/dokumen full width. Mobile semua stack.
- PRD §15 adalah source of truth field, required, type, limit, policy. Jangan menghardcode kapasitas minimum, file size, jam buka, deadline, prioritas atau contact; render backend policy dengan satuan. Format tanggal UI `20 Des 2026`, jam `08.00–10.00 WIB`; internal ISO/UTC sesuai kontrak. No phone/NIM extra kecuali policy mewajibkan. Data sensitif tidak muncul di query string, analytics atau local storage.
- Wizard P05 5 tahap: pilih fasilitas & jadwal; data pemohon; detail kegiatan; dokumen; review & submit. Step labels disesuaikan field grouping PRD §8/15; server validation tetap. Summary readonly pilihan di desktop kanan sticky, mobile accordion. Next primary, Back secondary, Cancel link M23 dirty; step invalid jangan lanjut. Draft in-memory atau server draft terotorisasi bila PRD/implementasi mendukung, tidak menjanjikan autosave. Browser leave warning jika dirty. Setelah sukses P06 server result, bukan timeout animation.
- Upload: label file type/size dari policy; drag drop plus file input. Show per-file queued/uploading/success/error, nama lengkap via wrapping, size, progress jika nyata, retry same file, replace/delete draft M25. Existing file tidak dihapus sebelum mutasi sukses; read-only historical version. Preview image/PDF M01 hanya URL temporer authorized, fallback link jika viewer gagal. Never display sensitive thumbnails publicly. No fabricated signature or approval artifact.
- Form admin: save bar sticky pada detail master panjang; secondary Cancel/Kembali, primary Simpan, changes indicator non-blocking. Review detail checklist before decision, CTA only permission/state. Modal confirmation menampilkan room/time/versi/alasan; submit loading, no double click; success toast+refresh; failure inline tetap form. Error 409 M20, no silent retry. Keyboard Enter harus trigger appropriate action (textarea newline); Escape cancel jika idle. Tidak auto-submit select/date change.
- Filter popup mobile gunakan drawer dengan Apply/Reset untuk filter kompleks; desktop inline fields, no mutation. Filter active count, chips removable. Dialog tidak membuka nested dialog; jika bantuan atau preview dibutuhkan, replace panel dengan return state preserved.

## 11. Cross-cutting visual states

| State | UI spec |
|---|---|
| Initial loading | page shell + skeleton matching layout; title static if safe, no fake rows/counts, aria-busy |
| Refetch filter | retain old scope data only if same scope; thin indicator + disable stale mutation; results live count after complete |
| No data | contextual empty title, explanation, one relevant CTA; no generic “Oops” |
| Filter no match | retain filter, reset CTA, empty table/grid |
| Form validation 422 | inline per field + summary, focus first error; preserve draft |
| Network / 5xx | inline banner with retry; don't claim success; no duplicate mutation |
| 401 admin | notice session expired, clear private data, route A01; return internal safe path |
| 401 guest | M05/M06, no old private content flash |
| 403 / 404 | X01 for admin scope denial; generic X02 for guest private data, no disclosure |
| 409 stale/slot | M20/M02; explain change, reload, retain safe inputs; confirm again |
| 429 | neutral warning, retry after server interval; no detail reveal |
| Optimizer no solution | warning panel + constraint summary + manual alternative or change preferences; no fake results |
| Optimizer unavailable | error panel with retry/manual option; no success percentages |
| Success | state from backend, toast, route/refresh per PRD, focus destination; no celebratory confetti on administrative decision |
| Offline | small inline “Koneksi terputus”, no offline queue of booking mutations; draft safe memory only |

Copy patterns: “Data telah berubah sejak halaman dibuka. Muat data terbaru sebelum melanjutkan.” / “Surat telah disetujui. Lanjutkan ke pengelola gedung untuk konfirmasi peminjaman.” / “Tidak ada pengajuan sesuai filter.” / “Belum ada alternatif yang memenuhi batasan saat ini.” Do not disclose internal stack trace, policy secret, private notes or exact identity in public tracking results.

## 12. Blueprint UI per halaman (60/60)

Setiap baris adalah satu page specification ID dari PRD, bukan jumlah file route fisik. Variant `baru`/`[id]` berbagi template. Gunakan sitemap PRD §6 untuk path, access guard, data, dan field detail; kolom berikut memperjelas layout, komponen, navigasi dan motion. Seluruh halaman mewarisi §7–11: heading, loading/empty/error, keyboard, responsive, status server, izin, dan feedback. Tidak perlu mendesain ulang card/button per route. Halaman publik max-width 1200, admin content area memakai grid §4. Semua route detail memiliki tombol kembali yang mempertahankan filter sah; default entrance §6.

### 12.1 Public portal (16)

| ID / nama / route | Blueprint desktop (urut atas → bawah) | Mobile, action, modal & transisi |
|---|---|---|
| P01 Beranda `/` | Navbar glass; hero light gradient 7/5 kolom: eyebrow “Peminjaman fasilitas kampus”, H1 “Ruang untuk setiap kegiatan.”, deskripsi, CTA Ajukan Peminjaman dan Lihat Fasilitas; kanan preview kartu ruang/jadwal dari data aman atau ilustrasi berlabel. Quick links katalog/kalender/tracking; fasilitas unggulan bila ada data; dua kartu jalur umum/fakultas dengan step; section manfaat konflik dan recovery; FAQ ringkas; footer. | Hero stack text→preview, CTA full-width bila sempit. CTA P05/P02; kalender P04, tracking P07, FAQ P15. Subtle entry hero; below-fold reveal max 5 cards. No fake counts/testimonial. |
| P02 Daftar fasilitas `/fasilitas` | Header H1 “Fasilitas Kampus”, subtitle; filter bar sticky bawah navbar bila cocok, jenis/fakultas/gedung/search/kapasitas/amenities, optional date/time, active chips; grid 3 cards (2 medium), count + pagination. Card owner, room, kapasitas, status bookable, CTA detail. | Mobile filter drawer dengan Apply/Reset, 1 card/row; P03 via detail, P05 via Ajukan bila eligible; M02 warning jika slot dipilih. Refetch skeleton kecil, tidak mengklaim available bila belum memilih slot. |
| P03 Detail fasilitas `/fasilitas/[slug]` | Breadcrumb, nama+type+owner, photo gallery 7/5 dengan side summary, kapasitas/amenities/lokasi/jam/aturan/dokumen; mini calendar atau slot selector; sticky action card kanan “Pilih jadwal” / “Ajukan Peminjaman”. | Stack gallery→meta→persyaratan→jadwal; sticky CTA bawah dengan safe area, disabled jika tidak bookable. M01 foto, M02 availability, P04 kalender, P05 prefill room. Gallery keyboard, no autoplay. |
| P04 Kalender `/kalender` | H1, subtitle WIB, filter facility, calendar toolbar §8.4, legend always visible, grid/agenda, optional detail slot. | Default day/agenda, filter drawer, prev/next large targets. M04 slot → P05/P03, M02 pending warning. No event identity. Crossfade grid only. |
| P05 Pengajuan baru `/pengajuan/baru` | H1, stepper lima, form panel 8 kolom + summary 4 kolom sticky. Step1 room/slot/kebutuhan; Step2 pemohon; Step3 detail kegiatan; Step4 upload; Step5 review+consent. Footer step Back/Next/Submit. | Progress “Langkah n dari 5”, accordion summary; M02/M01/M25/M03/M23. Next/back slide; state parent persists. Sukses P06; error tetap step, focus field. |
| P06 Pengajuan diterima `/pengajuan/berhasil` | Center card max 640, check receipt (bukan booking), ref, kode/tautan privat sekali tampil sesuai server, copy dan instruksi simpan, two-stage/one-stage summary, CTA Lihat Pengajuan. | Stack, copy confirmation toast; P09 jika akses sah, P07/P01. Tidak tampilkan kembali token jika session-only data hilang; arahkan tracking. |
| P07 Cari pengajuan `/lacak` | Center form max 520, H1 Lacak Pengajuan, nama pemohon + nama event, CTA Cari Pengajuan, privacy note, bantuan akses. Tidak ada login. | Input ≥16px; POST search, spinner+label, P08; M05 kode/M06 bantuan. Tidak menyimpan lookup ke URL. |
| P08 Hasil tracking `/lacak/hasil` | Header hasil ringkas, generic safe matching cards dengan ref tereduksi jika diizinkan, status minimal; prompt verifikasi akses privat; no-match/generic error. | Stack card, M05 → P09 jika valid, M06 bantuan, kembali P07. Jangan tampilkan dokumen, kontak, catatan atau detail identitas sensitif. |
| P09 Detail privat `/pengajuan/[id]` | Header ref/event, dua status, conflict/cancel flag; panel next action; timeline kiri, summary room/event kanan; sections dokumen dan riwayat versi. | Stack next action sebelum timeline; CTA sesuai stage P10/P11/P12/P13/P14, M21 cancellation, M05/M06 access. Fokus title setelah mutasi. No public index/cache. |
| P10 Revisi `/pengajuan/[id]/revisi` | Alert instruksi reviewer, editable fields yang diizinkan, locked context, document versions, review perubahan, sticky Save/Cancel. | Stack; M01/M25/M11/M23, M20 stale; P09 sukses. Perubahan material ditandai butuh review ulang, bukan menghapus versi. |
| P11 Ajukan ke gedung `/pengajuan/[id]/ajukan-gedung` | Blue info “Surat disetujui, belum booking”, summary gedung/room/slot, read-only data, dokumen diteruskan dan persyaratan tambahan, availability status terbaru; CTA Ajukan ke Pengelola Gedung. | Single column; M01/M02/M12/M20, P12/P13 bila konflik, P09 sukses. Fakultas tidak memiliki route aktif. |
| P12 Alternatif `/pengajuan/[id]/alternatif` | Header slot asal + conflict, cards opsi (room/time/capacity/amenities, alasan cocok, expiry, dampak ACC); compare list, no-solution panel. | Stack cards; Pilih Alternatif → P13, M29 tolak, refresh, M06 bantuan; disabled expired, kembali P09. No auto-select atau confirmed badge. |
| P13 Pemulihan `/pengajuan/[id]/pemulihan` | Before/after split, data dipertahankan, dokumen valid/perlu review/ganti, approval impact, route baru, upload yang perlu. | Before/after vertical dengan labels; M25/M19/M20/M23; kembali P12/P09; sukses P09 versi baru. No fake success. |
| P14 Bukti & dokumen `/pengajuan/[id]/bukti` | Header two status, tabs Dokumen/Surat ACC/Bukti Booking/Versi Sebelumnya; DocumentCard, history watermark, issue availability. | Tabs scroll, M01 fullscreen viewer, authorized download, kembali P09. ACC saja tidak menghasilkan bukti booking; historical status jelas. |
| P15 Panduan `/panduan` | H1, TOC anchors, two-path visual, FAQ accordion, arti status, konflik/revisi/cancel/tracking/privacy, CTA Ajukan dan Lacak. | TOC collapse, accordion animation 180ms, P05/P07/P02/P16; contact hanya config. |
| P16 Privasi `/privasi` | Prose max 720px, versi/effective date bila disediakan, sections purpose/data/akses/retensi/kontak, links panduan. | Plain readable prose, no decorative blur, P15/P05 back. Jangan mengarang kebijakan resmi; demo label. |

### 12.2 Admin authentication dan system (7)

| ID / nama / route | Blueprint desktop | Mobile, action & state |
|---|---|---|
| A01 Login `/admin/login` | Split 45/55: decorative brand panel with simple line art, form white max 420, logo, title Login Petugas, email/password, show/hide, CTA Masuk, bantuan. | Mobile form-only logo+title; M06 bantuan, success A04 role redirect. Generic auth error, no self-register. |
| A02 Aktivasi/reset `/admin/aktivasi` | Center max 480 card, mode activation/reset, token validity state, password+confirm, strength hints, submit. | No token display; invalid/expired panel + bantuan M06, success A01; strip token from URL after safe exchange if applicable. |
| A03 Profil `/admin/profil` | Role-aware shell, profile card name/email/role/scope readonly as policy, permitted profile fields and password section. | Stack, M27 password, M07 logout, M23 dirty, success toast and refresh; no self role change. |
| A04 Redirect `/admin` | Minimal logo + “Membuka dashboard petugas…” loading, no standalone menu. | Redirect server according to authorized role, A01 guest, X01 no assignment as policy; no wrong-role flash. |
| X01 403 `/403` | Shield illustration icon, H1 “Akses ditolak”, generic explanation, CTA Kembali ke dashboard saya (if authorized), login/bantuan if needed. | Center card, no resource metadata, M07 logout available as specified. |
| X02 404 `not-found` | H1 “Halaman tidak ditemukan”, search-free generic copy, safe return home/dashboard. | Same for private denial; do not reveal existence. |
| X03 Error `error` | Error icon, H1 “Terjadi kendala”, retry CTA, safe back; correlation ref only if safe. | No raw trace, avoid automatic mutation retry; error boundary reset only safe read. |

### 12.3 Ditmawa (6)

| ID / nama / route | Blueprint desktop | Mobile, action & state |
|---|---|---|
| D01 Overview `/admin/ditmawa` | H1+WIB date, KPI grid surat menunggu review/revisi/ACC belum submit gedung/konflik; actionable table; today calendar/decision history panels. | KPI 2/1 cols, stack table cards. KPI → D02 filter, details D03, D04/D06. Counts server only. |
| D02 Pengajuan Surat `/admin/ditmawa/pengajuan` | Header, tabs status, filters, DataTable ref/event/org/room/slot/submitted/status surat/booking/conflict/action; pagination. | Tabs scroll; mobile filters drawer, compact inbox cards; detail D03. No approve inline/bulk. |
| D03 Detail pengajuan `/admin/ditmawa/pengajuan/[id]` | Header ref/event, two badges, version, tabs Ringkasan/Dokumen/Kalender & Konflik/Riwayat. Main detail 8/4 checklist & action card; slot unavailable warning; sticky decision bar. | M01/M08/M09/M10/M38 as permission, M20 stale; D04 read-only, back D02 filter. “Setujui Surat” not booking. Action bar only allowed. |
| D04 Kalender Umum `/admin/ditmawa/kalender` | Read-only calendar §8.4, general room filter, legend, detail contextual. | M16 readonly, D03 permitted; no block/external edit/drag. |
| D05 Direktori Fasilitas `/admin/ditmawa/fasilitas` | Read-only directory table or cards with room/owner/capacity/policy/active. | M28 view, D04 calendar; no add/edit. |
| D06 Riwayat Keputusan `/admin/ditmawa/riwayat` | Filters period/status/room/ref, history table and version metadata. | D03 when authorized or M28 redacted historical detail; export P1 only. |

### 12.4 LOGAS/ASUS (12)

| ID / nama / route | Blueprint desktop | Mobile, action & state |
|---|---|---|
| L01 Overview `/admin/logas` | Scope header, KPI waiting/revision/conflict/today/cancellation; actionable booking table; today calendar + anonymous demand panel. | L02/L03/L04/L10 filtered; L06 create only capability. No unauthorized identities. |
| L02 Pengajuan per Gedung `/admin/logas/pengajuan` | Building selector prominent; tabs booking states; filter toolbar; table ref/event/org/building/room/slot/submit-to-building/ACC/booking/conflict. | Compact cards with two badges; L03. No pre-submit letters in inbox. |
| L03 Detail booking `/admin/logas/pengajuan/[id]` | Header + status ACC/booking/version; tabs Ringkasan/Surat ACC & Dokumen/Jadwal & Konflik/Riwayat; checklist operational, conflict alert, action panel. | M01/M13/M09/M10/M22/M38, M20 stale; L10/L11 conflict, L04 calendar; action hidden when ACC invalid. |
| L04 Kalender Booking `/admin/logas/kalender` | Scope/room/view toolbar, CTA Blokir Jadwal & Tambah Jadwal Eksternal, legend, grid. | Day/agenda; M15/M24/M16/M17, L03/L10/L11; no drag confirmed. |
| L05 Gedung `/admin/logas/gedung` | Search/status filter, permission-based Tambah Gedung, table/grid name/code/location/rooms/owner/status. | L06 detail/create; M17 nonaktif. Empty CTA only permission. |
| L06 Form gedung `/admin/logas/gedung/baru` atau `/admin/logas/gedung/[id]` | Create: max 800 form, readonly owner, draft status. Detail: metadata/status, tabs Ruangan/Pengajuan/Kalender with contextual links, dependencies panel. | M31/M17/M23; L08/baru, L02, L04; save create→detail. No owner reassignment here. |
| L07 Ruangan `/admin/logas/ruangan` | Filter building/search/capacity/amenity/status, room data table, CTA Tambah Ruangan. | L08 create/detail, L09 aturan, L04 calendar, M17. Scope preserved. |
| L08 Form ruangan `/admin/logas/ruangan/baru` atau `/admin/logas/ruangan/[id]` | Room form sections Identitas/kapasitas/amenities/lokasi/foto/aksesibilitas/status; right summary policy and readonly owner/route. Detail preview and dependencies. | M25/M28/M31/M17/M23; L09, L04, L02; create draft→detail. No false public publication. |
| L09 Aturan `/admin/logas/ruangan/[id]/aturan` | H1 room, weekly hours rows, closed days, limits/buffer, applicant policy, document requirements including stage 2, official priority options, inheritance preview. | Single-column sections; M31/M23; L08 back, L04 special schedule. Units and source labels. |
| L10 Konflik Jadwal `/admin/logas/konflik` | Filter room/date/state/actionable/offer, group cards/table room/interval/pending count/actionable/fixed occupancy/updated. | L11 detail; read-only groups if no actionable; aggregate anonymized. |
| L11 Detail konflik `/admin/logas/konflik/[id]` | Header conflict + scope, overlap timeline, request list, constraints and candidate controls; M32 trigger. Job progress, result allocation table + unallocated, offer history, manual option. | Stack tabs/sections; M32/M18/M33/M20; L03 detail permitted, L10 back. No auto-ACC, offers not locks, no stale result apply. |
| L12 Riwayat Peminjaman `/admin/logas/riwayat` | Filters date/status/ref/room/type; history table with event/version/status/actor and external type. | L03 authorized or M16 external/block; no hard delete; export P1. |

### 12.5 Kemahasiswaan Fakultas (12)

| ID / nama / route | Blueprint desktop | Mobile, action & state |
|---|---|---|
| F01 Overview `/admin/fakultas` | Faculty header, actionable counts and calendar/conflict panels; one-stage copy. | F02/F03/F04/F10/F06/baru if permitted; no LOGAS stage. |
| F02 Pengajuan Fakultas `/admin/fakultas/pengajuan` | Tabs and scoped filters, table ref/event/org/authorized pemohon/room/slot/status surat+booking. | F03 detail; inbox from first submit, no general letters. |
| F03 Detail pengajuan `/admin/fakultas/pengajuan/[id]` | Header two statuses, tabs Ringkasan/Dokumen/Kalender & Konflik/Riwayat, checklist and atomic action card. | CTA Setujui Surat & Konfirmasi Booking M14; M01/M09/M10/M22/M38/M20; F04/F10/F11, no P11. |
| F04 Kalender Ruangan `/admin/fakultas/kalender` | Faculty room/view toolbar, block/external CTA, pending overlay, grid. | M15/M24/M16/M17, F03/F10/F11; no edits outside scope. |
| F05 Gedung Fakultas `/admin/fakultas/gedung` | Faculty scoped directory, search/status, add if authorized. | F06 detail/create; M17; no general building. |
| F06 Form gedung `/admin/fakultas/gedung/baru` atau `/admin/fakultas/gedung/[id]` | Shared L06 template with readonly faculty owner, tabs Ruangan/Pengajuan/Kalender. | M31/M17/M23; F08/baru, F02, F04; select assigned scope before create. |
| F07 Ruangan `/admin/fakultas/ruangan` | Shared room directory filtered only faculty. | F08 create/detail, F09 rules, F04 calendar, M17. |
| F08 Form ruangan `/admin/fakultas/ruangan/baru` atau `/admin/fakultas/ruangan/[id]` | Shared L08 form, readonly owner and one-stage approval route, draft/preview/publish. | M25/M28/M31/M17/M23; F09/F04/F02. |
| F09 Aturan `/admin/fakultas/ruangan/[id]/aturan` | Shared policy editor without stage-two docs, shows faculty constraints/inheritance. | M31/M23, F08 back, F04 special schedule. |
| F10 Konflik Jadwal `/admin/fakultas/konflik` | Conflict group filters/table, all authorized faculty requests from initial submit. | F11 detail, no general/lintas fakultas data. |
| F11 Detail konflik `/admin/fakultas/konflik/[id]` | Shared optimizer workspace with faculty scope; actionable list, timeline, candidate selection, results and unallocated, history. | M32/M18/M33/M20, F03/F10; alternative selection returns review; no auto approval. |
| F12 Riwayat Peminjaman `/admin/fakultas/riwayat` | Scoped history table with two statuses and external records. | F03 authorized or M16 external, redacted history; P1 export. |

### 12.6 Super Admin (7)

| ID / nama / route | Blueprint desktop | Mobile, action & state |
|---|---|---|
| S01 Overview Sistem `/admin/super` | KPI unit/account/facility/assignment attention, recent config audit metadata, onboarding actions. | S03/S02/S07/S04/S06; no personal application docs/approval. |
| S02 Akun Petugas `/admin/super/akun` | Search/filter role/unit/status; table name/email/role/assignment/status; Buat Akun button. | M26 create/edit/reset, M17 disable; activation link once-only panel; no self-register/password display. |
| S03 Unit & Fakultas `/admin/super/unit` | Tabs Unit Pusat/Fakultas, filter, table code/name/type/admin/facilities/status. | M34 add/edit, M17 disable, S04 filtered assignment. |
| S04 Hak Akses & Assignment `/admin/super/assignment` | Tabs Matriks Role readonly, Assignment Admin, Gedung Tanpa Pengelola; table scope and privileges; warning last responsible admin. | M35/M17, S02/S07 links; no arbitrary cross-role grant. |
| S05 Konfigurasi `/admin/super/konfigurasi` | Vertical sections/tabs category/amenities, global policy, public content, demo; save/diff bar; effective date. | M36/M31/M23; no secrets, no unauthorized priority changes. |
| S06 Audit Log `/admin/super/audit` | Filter actor/time/action/unit/outcome/ref, dense metadata table, date/time WIB, read-only. | M37 redacted details; export P1; no edit/delete. |
| S07 Direktori Global `/admin/super/fasilitas` | Filter unit/type/building/status/assignment, read-only table, orphan scope warning. | M28 preview, S04 assignment; no room CRUD or operational booking. |

## 13. Modal, popup, drawer registry (38/38)

Universal dialog anatomy: overlay, centered solid white panel radius 20, header (title 22/28 + optional description + Close 44), body with semantic info sections, footer secondary left / primary right, padding 24 desktop/16 mobile, gap 16. Width sizes XS=360, S=440, M=560, L=720, XL=960, viewer=min(1100, viewport−32). Max-height 85dvh with body scroll and sticky footer; mobile ≤639 full-screen sheet for long forms, short confirmation centered with 16px margins. Backdrop click/ESC idle safe; destructive initial focus on Batal, form focus first appropriate field, no dismiss in-flight. Focus trap+restore. Error inside dialog, never behind backdrop. Success closes only on response, refresh+toast. For modal replaced by another (M33→M18, M16→M15 etc.), transfer state/return focus without stacking. Overlay opacity and panel motion §6; reduced motion instant. Native browser beforeunload for actual refresh only, not custom visual replacement.

| ID | Pattern / size | Anatomy, visual emphasis & primary action | Close/result handling |
|---|---|---|---|
| M01 | Viewer XL | Name/type/version header, white/neutral canvas, zoom/download authorized, close. Public photo only. | Restore source; fallback safe download on preview failure; mobile fullscreen. |
| M02 | Warning M | Amber pending or red fixed; room+WIB slot, anonymous count, explanation. Pending Tetap Ajukan / Pilih Jadwal Lain; fixed only alternative/choose another. | Return selector, keep form; never bypass fixed. |
| M03 | Confirm L | Event/room/slot, route, files, consent, info not booking; Kirim Pengajuan. | Periksa Lagi returns step 5; success P06. |
| M04 | Slot detail S | Date/time, room, badge, anonymous demand; Pilih Waktu or Lihat Ruangan. | P05/P03; M02 if pending. |
| M05 | Verify S | Code input show/hide, privacy text, Verifikasi; help M06. | Authorized P09/return route; generic error; rate limit. |
| M06 | Help M | Safe instructions, configured contact, no exposed code; Tutup/Panduan. | Return previous panel; no claim email sent. |
| M07 | Confirm S | Logout icon, session warning, Keluar/Batal. | M23 if dirty, clear cache+redirect A01 on success. |
| M08 | Decision L | Checklist, ref/version, public/internal notes separated, required ACC file if policy. Setujui Surat. | D03 refresh; info badge only; no booking. |
| M09 | Form M | Category, public instruction required, internal optional, approval impact; Kirim Permintaan Revisi. | Stay detail on success, P10 actionable. |
| M10 | Destructive M | Stage summary, required public reason, terminal effects; Tolak Pengajuan danger. | Detail refresh, preserve historic ACC if booking rejected. |
| M11 | Review L | Changes diff, docs, route and approval impact, consent; Kirim Revisi. | P09 on success; M20 on stale. |
| M12 | Confirm L | Room/slot, active ACC, forwarded docs, extra requirements, info not booking; Ajukan ke Pengelola Gedung. | P09, L02 inbox; M02/M20 if changed. |
| M13 | Decision L | Checklist ACC/operational, slot and warning other pending; Konfirmasi Booking. | Atomic success L03/calendar refresh; M20 conflict. |
| M14 | Decision L | Both statuses, room/time checklist, warning pending; Setujui Surat & Konfirmasi Booking. | Atomic F03 refresh; no partial success. |
| M15 | Form M | Room/start/end WIB, block type/reason, safe public label, pending impact; Simpan. | Calendar refresh, fixed conflict stays form. |
| M16 | Event detail M | Type/status/room/time/source, permission-based metadata, open request/edit/remove actions. | M15/M24/M17 replace if writable; readonly Ditmawa. |
| M17 | Destructive M | Object name, dependencies, impact, required reason when policy; Nonaktif/Arsip/Cabut/Hapus appropriate. | Block when dependency unresolved, no hard-delete master. |
| M18 | Offer L | Per-request options, before/after, impact, expiry, message; Kirim Penawaran. | Offer OPEN only; replace old active with explicit confirmation. |
| M19 | Recovery L | Before/after, keep/review/replace checklist, reroute, explicit checkbox; Terapkan. | P09 new version, M20/P12 on stale; no booking. |
| M20 | Stale M | Clear conflict/update message, delta if authorized; Muat Data Terbaru / Kembali. | Preserve safe draft; no silent retry. |
| M21 | Cancel M | Reason and impact; before confirmed Batalkan Pengajuan, confirmed Ajukan Pembatalan. | P09 refresh, confirmed slot retained while requested. |
| M22 | Decision M | Cancellation ref/slot/reason, decision mode and release consequence; Setujui Pembatalan/Tolak Permintaan/Batalkan Booking. | Atomic refresh; denied stays confirmed. |
| M23 | Dirty S | Unsaved warning, Tetap di Halaman (safe focus), Keluar Tanpa Menyimpan. | Continue intent only on confirm, not delete existing record. |
| M24 | Form M | External source/reference, category, room/interval, internal title, source checkbox, pending warning; Simpan. | Calendar refresh; no fake applicant/letter. |
| M25 | File M | Name/version/type/limit, replace/remove draft, progress/retry. | Return original form; previous file valid until server mutation. |
| M26 | Account L | Create/edit/reset variant, name/email/role/assignment/status, dependencies; save or Generate Link Sekali Pakai. | Success secure once-only link panel, no plaintext passwords. |
| M27 | Password S | Current/new/confirm, show/hide, strength text; Simpan. | Toast/login again if policy; generic rate/auth error. |
| M28 | Reference L | Facility metadata or redacted history, read-only key/value, preview, context link. | Tutup / Lihat Kalender / Kelola Assignment if allowed. |
| M29 | Offer decline S | Summary + optional reason, text request remains active; Tolak Tawaran. | P12/P09 refresh; not terminal request rejection. |
| M30 | Navigation drawer | Role/public menu, active route, scope, profile/logout where allowed. | Close on route, Escape/backdrop, M23 dirty guard; left admin/right public. |
| M31 | Diff L | Before/after table, effective date, dependencies, reason if critical; Simpan Perubahan. | Stay/reload detail on success; backend can reject impact. |
| M32 | Optimizer L | Scope/selected requests/fixed occupancy/candidates/time limit/priority policy; Jalankan Optimasi. | Close to job panel; no approval, failure inline. |
| M33 | Manual alternative M | Request, target room/slot, constraints, reason; Validasi Kandidat. | Feasible draft→replace with M18, invalid inline. |
| M34 | Unit M | Code/name/type/description/status, unique/dependencies; Simpan. | S03 refresh; no duplicate central unit. |
| M35 | Assignment L | Account, readonly role, unit/building/faculty, create permission if applicable, impact; Simpan/Cabut. | Audit/session invalidation, preserve coverage of active units. |
| M36 | Master M | Name/code/type/status; Simpan; nonaktif via M17. | S05 refresh; existing references retained. |
| M37 | Audit L | Timestamp/actor/role/unit/entity/action/outcome/correlation, redacted before/after; read-only. | Tutup, copy correlation ID if safe. |
| M38 | Private access L | Ref, reason, approved verification category, confirmation of offline verification; Terbitkan Ulang. | Only authorized stage reviewer+approved policy; revoke old sessions/token, display new token once through safe channel. |

### 13.1 Other overlays and non-modal states

- Topbar profile menu, scope selector, table row actions, sort dropdown, datepicker, filter popover: white surface, radius 10–14, shadow-2, min item 40 desktop/44 mobile, keyboard focus, escape close, anchored within viewport. Do not stack over modal if no portal focus strategy.
- Mobile filter drawer is reusable UI pattern, not new business route or additional PRD modal ID. Apply filters and close, Reset clears, Cancel discards unsaved filters. No mutation. Date picker may become full-screen calendar on mobile.
- Inline alerts are durable for status conflicts, privacy, approval and validation. Toast only secondary feedback; tooltip cannot hold essential label. Copy link/ref toast “Disalin” only after clipboard promise succeeds; fallback select/copy manual.
- File viewer fullscreen remains authorized route context; Escape returns panel and focus. Never keep sensitive file DOM after session invalidation.

## 14. Business-flow visual choreography (B01–B12)

| Flow | UI sequence / visible feedback | Guard / failure behavior |
|---|---|---|
| B01 Provisioning | Super S03 unit → S02 account → S04 assignment; LOGAS L05/06 buildings → L07/08 rooms → L09 rules; Faculty F05–09 equivalent; preview → publish. | No global room CRUD by Super; draft inactive until policy valid; M17/M31 deps. |
| B02 Initial submit | P02/P03/P04 → P05 step 1–5 → M03 → P06 → P09. | Pending warning M02 not lock; fixed unavailable blocks; duplicate timeout resolved server-side. |
| B03 Ditmawa review | D02 → D03 checklist → M08/M09/M10 → refresh + timeline P09. | ACC info blue only; if approved next action submit gedung; no direct LOGAS inbox before P11. |
| B04 Submit gedung | P09 ACC next-action → P11 summary reuse → M12 → P09 pending; L02 updates. | Token/private auth; ACC active version and available slot checked; M02/M20 if stale. |
| B05 LOGAS review | L02 → L03 → M13/M09/M10 → calendar L04 refresh. | Only after stage 2, scope assigned, atomic confirm; no stale or fixed overlap. |
| B06 Faculty review | F02 → F03 → M14/M09/M10 → F04 refresh; P09 timeline. | Both status changes atomically, no submit to gedung. |
| B07 Revision | P09 revision alert → P10 editable fields → M11 → P09; correct reviewer inbox. | Existing files/version preserved; material changes reroute/re-review; M20 stale. |
| B08 Conflict/recovery | L10/F10 → L11/F11 → M32 job → results → M18 offer; P09→P12→P13→M19→P09. Manual M33 or allowed self-service. | Fixed slots untouched; no solution honest; offers do not lock; no auto-ACC; review affected approval. |
| B09 Calendar | L04/F04 → M15/M24 create or M16 edit/remove → calendar refresh. | External/block fixed occupancy; atomic backend checks; pending warning; no drag confirmed. |
| B10 Cancellation | P09→M21; confirmed stays green + amber pending cancellation; operator L03/F03 M22 → result. | Before confirmed close immediately if allowed; after confirmed release only authorized decision; historical proof labeled. |
| B11 Tracking/access | P07 POST→P08 minimal→M05 verification→P09; M06 support/M38 if policy. | No account required; no public private docs; session invalidation clears DOM/cache. |
| B12 Admin/audit | S02–S05 mutation confirm→toast→S06 audit metadata; A03 account actions. | Permission scope, no last admin removal, no arbitrary grants, no operational approval by Super. |

### 14.1 Optimizer workspace layout (L11/F11) in detail

This is main differentiation and should receive high-fidelity design before decorative landing sections. Header: conflict group, original room+slot, scope chip, last updated. First row 3 metrics with labels `Permintaan bersaing`, `Dapat ditindak`, `Slot terkunci`; no fabricated scores. Body on desktop 7/5: overlap calendar (fixed green/gray, pending amber dashed) and selected actionable list/constraint card. Anonymous aggregate row never selectable. Setup button opens M32. Job panel shows queued/running/success/error based on backend and elapsed/phase only if available. Results table shows per request original vs proposed room/time, changes, feasibility/constraint validation, unallocated items, objective summary if backend provides it; no “AI confidence” percentage. Compare against fixed slots. Offers per request, CTA Kirim Penawaran M18, manual M33, rerun if stale M20. No auto-applied recommendations. Mobile sequential: header → summary → overlap agenda → setup → result cards → history. If infeasible, show known constraints, CTA manual or request preference changes, not invented alternatives. Operator cannot send offers for anonymous pre-stage-2 demand or scope outside assignments. Cross-unit self-service is routed via authorized PRD logic, never manual override.

### 14.2 Recovery comparison visual (P13)

Two bordered cards with headings “Sebelum” and “Usulan baru”; same row order facility/date/time/owner/capacity. Changed fields marked with text `Berubah` and info accent; no strikethrough alone. Below checklist:
- `Dipertahankan` neutral/check icon: valid event details and documents.
- `Perlu ditinjau` warning: documents/approvals affected by new room/date.
- `Perlu diganti` revision/danger as policy: required file upload M25.
- `Jalur persetujuan berikutnya` info: Ditmawa → submit gedung again if required, or relevant faculty; no hidden reroute.
- Explicit checkbox “Saya memahami perubahan ini dapat memerlukan persetujuan ulang.” CTA Terapkan Perubahan (M19). Backend result decides state; no promise that all former approval remains valid. On mobile render before/after sequential with field labels, keep both in DOM with logical reading order. No confetti after recovery; show updated timeline and next action.

## 15. Frontend implementation contract (Next.js)

### 15.1 Project structure dan boundaries

Contoh organisasi source code (bukan instruksi mengganti route PRD atau menambahkan dependency yang belum disepakati):

```text
src/
  app/
    layout.tsx                 # fonts, global styles, providers, skip link
    globals.css                # semantic tokens + base styles
    (public)/layout.tsx         # PublicNavbar, main, PublicFooter
    (public)/template.tsx       # optional entrance boundary
    (public)/page.tsx            # P01
    (public)/fasilitas/          # P02–P03
    (public)/kalender/           # P04
    (public)/pengajuan/          # P05–P06/P09–P14
    (public)/lacak/              # P07–P08
    (public)/panduan/            # P15
    (public)/privasi/            # P16
    admin/                      # A01–A04 + protected role groups
      (auth)/login/
      (auth)/aktivasi/
      (protected)/layout.tsx    # authorized AdminShell
      (protected)/ditmawa/      # D01–D06
      (protected)/logas/        # L01–L12
      (protected)/fakultas/     # F01–F12
      (protected)/super/        # S01–S07
      (protected)/profil/       # A03
      (protected)/page.tsx      # A04 role redirect
    403/page.tsx                # X01
    not-found.tsx               # X02
    error.tsx                   # X03 client boundary
  components/
    ui/                         # button, input, dialog, tabs, table, skeleton
    shell/                      # navbar, sidebar, topbar, footer, scope selector
    motion/                     # MotionProvider, StepTransition, PageEnter
    facilities/                 # FacilityCard, FacilityForm, RoomRules
    calendar/                   # CalendarGrid, CalendarAgenda, SlotLegend
    applications/               # Wizard, Timeline, ReviewPanel, Documents
    conflicts/                  # ConflictGroup, OptimizerResults, RecoveryDiff
    feedback/                   # EmptyState, ErrorState, InlineAlert, Toast
  lib/
    ui/                         # status mapping, format WIB, safe display helpers
    auth/                       # server-authorized session/scope interface
    api/                        # typed data contracts from PRD/backend
    validation/                 # shared client schema (server checks remain mandatory)
  styles/
    tokens.css                  # semantic CSS tokens
  tests/                        # visual, a11y, interaction and integration fixtures
```

Gunakan server rendering untuk shell dan data yang boleh diakses secara server-side; client component hanya untuk kalender, form wizard, filter interaktif, modal, motion dan mutasi. Layout admin melakukan session/scope guard di server; endpoint/backend tetap memeriksa permission pada setiap request. Jangan menjadikan semua halaman `use client` demi animasi. Jangan memakai UI state sebagai sumber kebenaran status. Query cache per role dan unit, invalidasi sesuai PRD. Halaman privat jangan di-static-cache atau diprefetch dengan data sensitif; `loading.tsx` hanya skeleton tanpa PII. Session expired/403 hapus data dari view seketika, tanpa exit animation yang memperlihatkan konten lama. Route groups tidak mengubah URL. Pisahkan layout auth dari protected layout agar tidak terjadi redirect loop. Gunakan `next/link` untuk internal navigation, anchor native untuk download terotorisasi, dan tombol untuk mutasi. Jangan hardcode akses berdasarkan nama tampilan role.

### 15.2 Font implementation

Contoh `app/layout.tsx`; cek integrasi dengan versi Next.js/React yang ada di lockfile. Jika build environment offline, gunakan `next/font/local` dan file berlisensi yang dimiliki tim; jangan menyimpan binary font tanpa izin. Kedua font diusulkan sebagai variable font sehingga weight sesuai §3. Jangan mengandalkan runtime request ke Google Fonts.

```tsx
import { Inter, Plus_Jakarta_Sans } from 'next/font/google';
import type { ReactNode } from 'react';
import { MotionProvider } from '@/components/motion/content-transition';
import './globals.css';

const inter = Inter({ subsets: ['latin'], display: 'swap', variable: '--font-inter' });
const jakarta = Plus_Jakarta_Sans({ subsets: ['latin'], display: 'swap', variable: '--font-jakarta' });

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id" className={`${inter.variable} ${jakarta.variable}`}>
      <body>
        <a href="#main-content" className="skip-link">Lewati ke konten utama</a>
        <MotionProvider>{children}</MotionProvider>
      </body>
    </html>
  );
}
```

Setiap public/admin/auth/system shell bertanggung jawab memiliki tepat satu `main id="main-content"` yang terlihat (jangan nested main). Pastikan target skip link dapat difokuskan, misalnya `tabIndex={-1}`; route guard/error shell juga memiliki target. Jangan me-render navbar ganda pada template route.

### 15.3 Canonical CSS tokens (light theme)

Salin ke `styles/tokens.css` dan import sekali dari `globals.css`. Raw colors hanya boleh muncul di token, asset/ilustrasi, forced-colors fallback, atau kebutuhan chart yang terdefinisi. Komponen mengambil semantic token; jika pakai Tailwind, mapping theme ke CSS var, bukan duplikasi hex di semua JSX. Nilai ini mengikuti §2–6.

```css
:root {
  color-scheme: light;
  --brand-50:#F0FDFA; --brand-100:#CCFBF1; --brand-200:#99F6E4;
  --brand-300:#5EEAD4; --brand-400:#2DD4BF; --brand-500:#14B8A6;
  --brand-600:#0D9488; --brand-700:#0F766E; --brand-800:#115E59;
  --brand-900:#134E4A; --brand-950:#042F2E;
  --blue-50:#EFF6FF; --blue-100:#DBEAFE; --blue-500:#3B82F6;
  --blue-700:#1D4ED8; --blue-900:#1E3A8A;
  --slate-50:#F8FAFC; --slate-100:#F1F5F9; --slate-200:#E2E8F0;
  --slate-300:#CBD5E1; --slate-400:#94A3B8; --slate-500:#64748B;
  --slate-600:#475569; --slate-700:#334155; --slate-800:#1E293B;
  --slate-900:#0F172A; --white:#FFFFFF;
  --canvas:var(--slate-50); --surface:var(--white); --surface-hover:var(--slate-100);
  --surface-pressed:var(--slate-200); --surface-selected:var(--brand-50);
  --text-primary:var(--slate-900); --text-secondary:var(--slate-600);
  --text-muted:var(--slate-500); --text-on-primary:var(--white);
  --text-placeholder:var(--slate-600); --text-disabled:var(--slate-600);
  --border-subtle:var(--slate-200); --border-control:var(--slate-500);
  --border-hover:var(--slate-700); --focus:var(--blue-700);
  --primary:var(--brand-700); --primary-hover:var(--brand-800);
  --primary-pressed:var(--brand-900); --disabled-bg:var(--slate-200);
  --link:var(--brand-700); --link-hover:var(--brand-800);
  --success-bg:#ECFDF5; --success-fg:#166534; --success-border:#16A34A;
  --warning-bg:#FFFBEB; --warning-fg:#92400E; --warning-border:#B45309;
  --danger-bg:#FEF2F2; --danger-fg:#B91C1C; --danger-border:#B91C1C;
  --danger-hover:#991B1B; --danger-pressed:#7F1D1D;
  --info-bg:#EFF6FF; --info-fg:#1D4ED8; --info-border:#2563EB;
  --neutral-bg:#F1F5F9; --neutral-fg:#475569; --neutral-border:#64748B;
  --revision-bg:#FFF7ED; --revision-fg:#9A3412; --revision-border:#C2410C;
  --offer-bg:#F5F3FF; --offer-fg:#6D28D9; --offer-border:#7C3AED;
  --unavailable-bg:#E2E8F0; --unavailable-fg:#334155; --unavailable-border:#64748B;
  --font-body:var(--font-inter, ui-sans-serif), system-ui, sans-serif;
  --font-heading:var(--font-jakarta, ui-sans-serif), system-ui, sans-serif;
  --font-mono:ui-monospace, SFMono-Regular, Consolas, monospace;
  --fs-display:3.5rem; --lh-display:4rem;
  --fs-h1:2.5rem; --lh-h1:3rem;
  --fs-page:1.75rem; --lh-page:2.25rem;
  --fs-h2:1.75rem; --lh-h2:2.25rem;
  --fs-h3:1.375rem; --lh-h3:1.875rem;
  --fs-h4:1.125rem; --lh-h4:1.625rem;
  --fs-lead:1.125rem; --lh-lead:1.75rem;
  --fs-body:1rem; --lh-body:1.5rem;
  --fs-admin:.875rem; --lh-admin:1.375rem;
  --fs-label:.875rem; --lh-label:1.25rem;
  --fs-small:.8125rem; --lh-small:1.25rem;
  --fs-caption:.75rem; --lh-caption:1.125rem;
  --fs-kpi:2rem; --lh-kpi:2.5rem;
  --space-1:.25rem; --space-2:.5rem; --space-3:.75rem; --space-4:1rem;
  --space-5:1.25rem; --space-6:1.5rem; --space-8:2rem; --space-10:2.5rem;
  --space-12:3rem; --space-16:4rem; --space-20:5rem; --space-24:6rem;
  --radius-xs:4px; --radius-sm:6px; --radius-md:10px; --radius-lg:14px;
  --radius-xl:20px; --radius-2xl:28px; --radius-full:999px;
  --shadow-0:none;
  --shadow-1:0 1px 2px rgb(15 23 42 / .06),0 4px 12px rgb(15 23 42 / .04);
  --shadow-2:0 8px 24px rgb(15 23 42 / .10);
  --shadow-3:0 24px 64px rgb(15 23 42 / .18);
  --glass-nav:rgb(255 255 255 / .92); --glass-preview:rgb(255 255 255 / .86);
  --glass-topbar:rgb(255 255 255 / .96); --glass-border:rgb(100 116 139 / .20);
  --glass-blur:16px; --glass-blur-small:8px; --backdrop:rgb(15 23 42 / .48);
  --gradient-hero:linear-gradient(135deg,#F0FDFA 0%,#F8FAFC 55%,#EFF6FF 100%);
  --gradient-dark:linear-gradient(125deg,#042F2E,#134E4A 70%,#115E59);
  --sidebar-width:248px; --sidebar-collapsed:72px; --topbar-height:64px;
  --navbar-height:72px; --public-max:1200px; --prose-max:720px;
  --control-height:44px; --control-height-lg:48px;
  --z-sticky:20; --z-nav:30; --z-dropdown:40; --z-drawer-backdrop:50;
  --z-drawer:60; --z-dialog-backdrop:70; --z-dialog:80; --z-toast:90; --z-tooltip:100;
  --duration-micro:120ms; --duration-fast:160ms; --duration-enter:220ms;
  --duration-exit:150ms; --duration-sheet:260ms; --duration-layout:240ms;
  --ease-enter:cubic-bezier(.16,1,.3,1); --ease-standard:cubic-bezier(.2,.8,.2,1);
  --ease-exit:cubic-bezier(.4,0,1,1);
}
@media (max-width:767px) {
  :root {
    --navbar-height:64px; --fs-display:2.25rem; --lh-display:2.75rem;
    --fs-h1:1.875rem; --lh-h1:2.375rem; --fs-page:1.5rem; --lh-page:2rem;
    --fs-h2:1.5rem; --lh-h2:2rem; --fs-h3:1.25rem; --lh-h3:1.75rem;
    --fs-lead:1rem; --lh-lead:1.625rem; --fs-kpi:1.75rem; --lh-kpi:2.25rem;
  }
}
```

### 15.4 Base style dan component recipe

```css
*, *::before, *::after { box-sizing: border-box; }
body { margin:0; background:var(--canvas); color:var(--text-primary);
  font-family:var(--font-body); font-size:var(--fs-body); line-height:var(--lh-body); }
button, input, select, textarea { font:inherit; }
::selection { background:var(--brand-100); color:var(--brand-900); }
:focus-visible { outline:2px solid var(--focus); outline-offset:3px; }
.dark-hero :focus-visible { outline-color:var(--white); }
.skip-link { position:fixed; inset:8px auto auto 8px; z-index:var(--z-tooltip);
  transform:translateY(-200%); padding:12px; color:var(--text-primary); background:var(--surface); }
.skip-link:focus { transform:translateY(0); }
.display-title { font:800 var(--fs-display)/var(--lh-display) var(--font-heading); letter-spacing:-.045em; }
.page-title { font:700 var(--fs-page)/var(--lh-page) var(--font-heading); letter-spacing:-.025em; }
.tabular { font-variant-numeric:tabular-nums; }
.admin-content { font-size:var(--fs-admin); line-height:var(--lh-admin); min-width:0; }
.surface-card { background:var(--surface); border:1px solid var(--border-subtle);
  border-radius:var(--radius-lg); padding:var(--space-5); }
.btn { display:inline-flex; align-items:center; justify-content:center; gap:var(--space-2);
  min-height:var(--control-height); padding:10px 16px; border:1px solid transparent;
  border-radius:var(--radius-md); font-size:var(--fs-label); line-height:var(--lh-label);
  font-weight:600; cursor:pointer; text-decoration:none;
  transition:background-color var(--duration-micro),border-color var(--duration-micro),color var(--duration-micro); }
.btn-primary { background:var(--primary); color:var(--text-on-primary); }
.btn-primary:not(:disabled):not([aria-disabled='true']):hover { background:var(--primary-hover); }
.btn-primary:not(:disabled):not([aria-disabled='true']):active { background:var(--primary-pressed); }
.btn-secondary { background:var(--surface); color:var(--slate-700); border-color:var(--border-control); }
.btn-secondary:not(:disabled):hover { background:var(--surface-hover); }
.btn-danger { background:var(--danger-fg); color:var(--white); }
.btn-danger:not(:disabled):hover { background:var(--danger-hover); }
.btn:disabled, .btn[aria-disabled='true'] { background:var(--disabled-bg); color:var(--text-disabled); cursor:not-allowed; }
.field { width:100%; min-height:var(--control-height); padding:10px 12px; border:1px solid var(--border-control);
  border-radius:var(--radius-md); background:var(--surface); color:var(--text-primary); }
.field::placeholder { color:var(--text-placeholder); opacity:1; }
.field:hover:not(:disabled) { border-color:var(--border-hover); }
.field:focus-visible { border-color:var(--focus); }
.field[aria-invalid='true'] { border-color:var(--danger-border); }
.field:disabled { background:var(--surface-hover); color:var(--text-disabled); }
.status-badge { display:inline-flex; align-items:center; gap:4px; border-radius:var(--radius-full);
  padding:4px 8px; font-size:var(--fs-caption); line-height:var(--lh-caption); font-weight:600; }
.status-badge[data-tone='info'] { background:var(--info-bg); color:var(--info-fg); }
.status-badge[data-tone='success'] { background:var(--success-bg); color:var(--success-fg); }
.status-badge[data-tone='warning'] { background:var(--warning-bg); color:var(--warning-fg); }
.status-badge[data-tone='danger'] { background:var(--danger-bg); color:var(--danger-fg); }
.status-badge[data-tone='neutral'] { background:var(--neutral-bg); color:var(--neutral-fg); }
.status-badge[data-tone='revision'] { background:var(--revision-bg); color:var(--revision-fg); }
.status-badge[data-tone='offer'] { background:var(--offer-bg); color:var(--offer-fg); }
@media (max-width:767px) { .field { font-size:1rem; } .surface-card { padding:var(--space-4); } }
@media (prefers-reduced-motion:reduce) {
  html { scroll-behavior:auto; }
  .decorative-motion,.skeleton-shimmer { animation:none!important; }
  .btn,.field,.facility-card,.glass-nav { transition:none!important; }
}
@media (forced-colors:active) {
  .status-badge,.btn,.field { border:1px solid ButtonText; }
  :focus-visible { outline:2px solid Highlight; }
}
```

Ini recipe dasar, bukan library lengkap. Implementasi wajib memiliki event guard untuk `aria-disabled` (atribut saja tidak menghentikan klik), native `disabled` untuk submit yang sedang berjalan, accessible label, semantic html, dan component variants sesuai tabel. Pakai CSS hover hanya pada perangkat pointer fine bila efek translate dekoratif. Jangan membuat tombol custom div tanpa keyboard semantics. Jika memakai Tailwind, utility responsive dan data attribute variants harus tetap menggunakan token di atas; jangan bergantung pada sintaks versi tertentu sampai versi Tailwind diputuskan.

### 15.5 Animation implementation pattern

`PageEnter` di template untuk entrance yang aman; `AnimatePresence` untuk wizard, accordion, toast, konten tab atau panel lokal. Untuk panel keluar, pastikan tidak ada fokus yang tertinggal pada elemen yang sedang exit. Contoh entrance: useReducedMotion → initial false atau opacity 1, y 0; normal opacity 0, y 8 → opacity 1, y 0, 220ms ease `[.16,1,.3,1]`. Admin route entrance 160ms, y 0. Tidak menggunakan `key={pathname}` pada root layout karena menghapus state global dan sidebar. Untuk wizard, state form berada di parent dan validasi per step sebelum animasi. Saat user menekan Back cepat, transaksi input dan step index harus konsisten; lock duplicate navigation selama mutasi server, bukan selama setiap animasi. Tidak menunda status error/permission revoke. Gunakan `LazyMotion` jika cocok dengan runtime dan hasil bundle analysis; jangan menginstal tambahan untuk efek yang bisa CSS.

Motion testing: normal, reduced-motion, repeated clicks, route interrupted by browser Back, streaming loading, error/retry, resize ketika drawer terbuka, dan session expired saat modal. Exit full-page hanya jika sudah dibuktikan bekerja dengan versi App Router tim; jika tidak, gunakan entrance route + exit lokal yang jelas. Tidak perlu View Transition API eksperimental sebagai dependency P0.

### 15.6 Component contract & implementation order

| Komponen | Props konseptual (sesuaikan type backend) | Guard / story minimal |
|---|---|---|
| Button | variant, size, pending, disabled, leadingIcon, children | default/hover/focus/pressed/pending/disabled; double submit |
| StatusBadge | kind (letter/booking/conflict/cancellation/offer), value | exhaustive mapping; unknown→neutral + refresh; label tidak ditebak |
| FacilityCard | facility, selectedInterval?, availabilitySummary? | unknown/pending/fixed/inactive; tanpa foto; safe link |
| Calendar | scope, view, interval, occupancy, onSelect | anonymous public, role read-only, fixed/pending overlap, stale |
| RequestTimeline | milestones, statuses, activeRevision, nextAction | ACC belum booking, revisi, canceled, faculty one stage |
| DocumentCard | authorized metadata, onPreview, onDownload | public absent; expired access; historic version |
| Dialog | id, title, description, open, onClose, pending | focus trap/restore, error, responsive, no stacking |
| RecoveryDiff | before, after, impact, allowedActions | change material, no alternative, stale, affected approval |
| OptimizerResults | job, scope, candidates, unallocated, allowedActions | running/error/infeasible/stale; no auto-confirm |
| DataTable | columns, rows, pagination, sort, filters, actions | empty/error/long text; no unauthorized row data |

Build sequence: tokens → typography/button/input/status → shell/nav → catalog/calendar → wizard/tracking → Ditmawa → LOGAS/faculty shared workspace → optimizer/recovery → super admin → error/permission/a11y polish. Shared layout primitives and feature components are reused; avoid copying dashboard JSX per role when structure identical. Scope and permissions still server-enforced independently. Use story fixtures with conspicuous `SIMULASI` label, no actual NIM/documents. PRD acceptance tests remain authoritative.

## 16. Accessibility, privacy dan internationalization

### 16.1 Accessibility acceptance baseline

Target WCAG 2.2 AA sebagai standar desain/pengujian, bukan sertifikasi. Normal text minimal 4.5:1; large text (≥24 CSS px regular atau ≥18.66 px bold) minimal 3:1; non-text essential control boundary/indicator minimal 3:1 against adjacent colors. Uji focused, hover, pressed, selected, glass composite, over-image, disabled explanations, error state, dan forced-colors. Teks dekoratif dan disabled exception tidak menjadi alasan untuk mengaburkan instruksi penting. Kontras rasio statis terlampir di §19; composited surfaces perlu uji browser.

Keyboard: Tab urutan visual/logis, Shift+Tab, Enter/Space, Escape, arrow keys pada tabs/menu/calendar sesuai pattern, fokus terlihat dan tidak tertutup sticky nav. Skip link berfungsi. Modal focus trap dan restore, hidden background inert. Drawer dan popup ditutup tanpa kehilangan draft. Tidak ada drag-only action. Semua actionable targets default ≥44×44 CSS px, dense table visual 36px hanya jika hit area aman, minimal WCAG AA 24×24 atau exception spacing sesuai aturan. Tidak ada informasi hover-only. Screen reader: `aria-live` untuk hasil lookup dan status penting, `aria-busy` untuk container, `aria-describedby` untuk helper/error, `aria-invalid`, fieldset/legend, caption tabel dan scope header. Jangan live announce setiap frame/progress tick; announce phase meaningful. Icon dekoratif disembunyikan; ikon aksi wajib nama spesifik. Form error summary berisi link ke field, fokus error pertama; errors tidak cuma warna. Kalender menyediakan agenda/list alternatif dan legend.

Reflow 320 CSS px (kecuali grid data yang secara alami perlu dua dimensi, tetap sediakan alternatif agenda), zoom 200%, text spacing pengguna (line height 1.5, paragraph spacing 2× font size, letter spacing .12em, word spacing .16em), reduced motion dan high contrast/forced colors. Jangan mengatur `user-scalable=no`. Heading hierarkis, `lang=id`, route title sesuai halaman, link purpose jelas, tidak memakai placeholder untuk label. Test keyboard-only dan screen reader nyata, bukan hanya automated axe. Sediakan pesan proses dan waktu tunggu yang tidak menghalangi navigasi kecuali mutasi berisiko. Timer expiry ditampilkan dengan waktu absolut WIB; tidak auto-extend tanpa kebijakan.

### 16.2 Privacy by design

Public catalog/calendar: metadata fasilitas yang diizinkan, slot occupancy dan jumlah pending anonim jika kebijakan mengizinkan; tidak tampilkan nama pemohon, NIM, nama kegiatan, nomor HP atau isi surat. Lookup nama+event exact/controlled via POST, hasil minimal sesuai PRD (jangan menerapkan autocomplete nama orang), response generic saat tidak ditemukan/akses terbatas, rate limit dan safe cache. Nama+event bukan autentikasi. Aksi lanjutan/file menggunakan kode/tautan privat dan scoped guest session. Jangan memasukkan PII atau token ke URL query, log, analytics, tooltip debug, storage local, snapshot visual atau referer; mekanisme tautan privat mengikuti kontrak backend, redeem secara aman lalu bersihkan URL. Token hanya sekali ditampilkan pada alur yang sah, copy action dan warning aman. Jangan menampilkan raw storage URLs. Session expired: hide private UI segera, show verify M05 atau login A01, jangan restore cache lama tanpa authorization.

Admin hanya melihat detail sesuai assignment dan stage. LOGAS pre-stage-2 hanya aggregate pending; inbox gedung berisi dokumen yang sudah ACC dan benar-benar disubmit pemohon. Ditmawa tidak boleh mengubah jadwal. Super Admin tidak melakukan booking approval. UI menampilkan alasan bila valid state tidak memenuhi guard, tetapi menyembunyikan aksi di luar permission. Backend tetap authoritative. Jangan menaruh sensitive data di client bundle atau HTML public. Masking log dan safe error ID, no stack trace. File viewer memiliki fallback download yang sama-sama authorized; cache private disesuaikan kebijakan. Jangan memotret/upload dokumen sungguhan untuk demo.

### 16.3 Bahasa UI & format data

Bahasa Indonesia default, konsisten dengan istilah Ditmawa, LOGAS/ASUS, Kemahasiswaan Fakultas, Surat, Booking. `ACC` boleh pada konteks pengguna kampus, tetapi label status memakai “Surat disetujui”. No emoji di admin. Date/time memakai `Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta', ...})` dengan timezone WIB eksplisit, format 20 Des 2026, 08.00–10.00 WIB; backend menyimpan waktu sesuai kontrak (jangan parse string lokal ambigu); input timezone jelas, interval end exclusive sesuai PRD. Angka `Intl.NumberFormat('id-ID')`; kapasitas `120 orang`; bytes human-readable dengan ukuran asli jika perlu. Fallback kosong `—` + penjelasan bila penting, bukan `0` palsu. Error copy aksi-oriented tanpa menyalahkan user. Untuk string panjang (nama gedung, event, file) gunakan wrapping, tidak memotong data penting; dukung karakter Indonesia/non-ASCII. Font latin fallback harus bekerja untuk karakter lain. Jangan menampilkan kode enum mentah ke pemohon.

## 17. Responsive blueprint, performance dan asset standards

| Area | 320–639px | 640–1023px | ≥1024px |
|---|---|---|---|
| Public nav | logo+CTA ringkas+hamburger | sama hingga 1199px | full nav mulai 1200px |
| Landing hero | headline, lead, CTA stack, preview di bawah | 1/2 col sesuai ruang | 7/5 split, max 1200 |
| Catalog | 1 card/row; filter drawer | 2 cards/row | 3 cards; sidebar filter bila muat |
| Calendar | day/agenda, sticky date | week bila muat, agenda tersedia | week/month; toolbar lengkap |
| Wizard | step count+form stack; safe sticky CTA | form dengan summary di bawah/side | 7/5 form-summary, sticky summary |
| Tracking/recovery | timeline vertical, status stack | 2 cards jika cukup | 8/4 or equal before-after |
| Admin nav | drawer, topbar 64 | drawer sampai 1023 | expanded/collapsed sidebar |
| Admin table | card list atau scroll table | compact table | full columns and filters |
| Detail review | action panel setelah context; sticky CTA bila tidak obscures | panels stack | 8/4 layout, review aside |
| Modal | short centered / long fullscreen | centered max-height 85dvh | sizes XS–XL, sticky footer |
| Optimizer | sequential agenda and result cards | 1–2 col | 7/5 workspace, result table |

At 1024–1199 admin sidebar dapat default collapsed jika content sempit; prefer user setting, tidak berubah tiap route. Pada mobile keyboard terbuka, action bar tidak memotong field; modal max-height pakai viewport dinamis; jika perlu action bar berpindah ke flow. Horizontal page overflow adalah bug, kecuali container data yang jelas. Uji 320, 360, 390, 768, 1024, 1280, 1440, 1920 dengan text long. Landscape phone dan tablet. Uji touch dan mouse, device low-end. Gunakan `next/image` untuk foto katalog dengan dimensi/aspect ratio yang diketahui, `sizes` responsive dan lazy loading below fold; preload hanya LCP image yang memang diperlukan; alt akurat. Jangan gunakan placeholder fake image kampus. SVG logo/ikon vektor; ilustrasi dekoratif aria-hidden. Compress asset ke WebP/AVIF bila sesuai, tetap simpan original yang berizin. Jangan memuat semua PDF preview atau calendar events pada initial landing. Lazy load calendar/optimizer/preview heavy client component dan chunk role yang tidak sedang aktif. Batasi list server pagination. Tidak ada polling agresif, stop saat background/expired; refresh dengan feedback data stale. Pakai transform/opacity untuk motion, hindari layout thrash; tidak ada continuously animated glass/gradient. Browser baseline rekomendasi dua versi stabil terbaru Chrome/Edge/Firefox/Safari + Android/iOS; final matrix ditentukan tim berdasarkan pengguna nyata.

Performance target (pengukuran belum dilakukan): LCP ≤2.5s, INP ≤200ms, CLS ≤0.1 pada p75 kunjungan nyata bila tersedia. Lab test pakai mobile throttling dan fixture, laporkan kondisi pengukuran, jangan mengklaim p75 field dari Lighthouse. Hindari menambah dependency untuk sekadar satu icon/effect; review bundle sebelum/ sesudah Motion, calendar, viewer. Skeleton reserve height agar tidak layout shift; fonts swap dan fallback metrics. Gunakan error retry dan offline notice, jangan menyatakan submit sukses sebelum backend response. Tidak ada offline queue otomatis untuk keputusan administratif.

## 18. Handoff, test matrix dan acceptance criteria

### 18.1 Figma / design handoff yang disarankan

File design dapat dibagi: `00 Cover & decisions`, `01 Foundations`, `02 Components`, `03 Public`, `04 Ditmawa`, `05 LOGAS`, `06 Faculty`, `07 Super`, `08 Auth/System`, `09 Flows & overlays`, `10 QA`. Frame naming `P05 / Desktop / Step 3 / Potential conflict` atau `L03 / Mobile / Slot unavailable`; overlay `M13 / Default`, `M13 / Submitting`, `M13 / Error stale`. Variables collections Color (raw/semantic), Type, Spacing, Radius, Motion, Layout; light baseline only. Auto layout, constraints, min width, text wrapping; component variants state, size, tone, role scope where needed. Annotate link target ID, modal ID, trigger, permission, pending and error behavior. Tidak perlu desain 60 route unik dari nol: gunakan variant template, tetapi setiap ID punya frame/annotation yang dapat ditelusuri. Design assets Figma tidak dibuat oleh dokumen ini.

### 18.2 UI test matrix (minimum release gate)

| ID | Skenario | Kriteria lulus |
|---|---|---|
| DS01 | Token primary/default/hover/pressed | Warna, label, focus ring sesuai §2; tidak ada hardcoded theme berbeda |
| DS02 | Typography mobile/desktop | Semua heading/body/label sesuai token, zoom 200% tidak kehilangan konten |
| DS03 | Glass on/off | Navbar/hero readable pada scroll dan reduced transparency; fallback solid |
| DS04 | Reduced motion | Enter/exit lokal tanpa translate/delay nonessential; status tetap update |
| DS05 | Navigation public | Navbar desktop/mobile sesuai P01–P16, no login pemohon, CTA route benar |
| DS06 | Navigation admin | Sidebar sesuai role, active route/breadcrumb, collapse/mobile menu, scope selector |
| DS07 | Keyboard & dialog | Tab trap, ESC safe, restore focus, dirty confirm, no stacked overlays |
| DS08 | Forms validation | label, error summary, field errors, focus, preserved input, upload retry |
| DS09 | Pending warning | amber + label/count anonim; tidak mengunci slot dan tidak confirmed |
| DS10 | Fixed conflict | red/blocked label; tidak ada CTA bypass; alternative path |
| DS11 | Public privacy | no names/docs in calendar, no PII autocomplete, no private UI before verify |
| DS12 | Tracking | nama+event minimal; M05 private; invalid/expired generic, no token leakage |
| DS13 | Ditmawa ACC | biru surat disetujui; booking NOT_SUBMITTED; CTA P11, bukan success booking |
| DS14 | Submit gedung | reuse data/files; M12; hanya masuk L02 gedung sah setelah sukses |
| DS15 | LOGAS confirm | M13, no optimistic confirmation, green only after backend, calendar refresh |
| DS16 | Faculty confirm | M14 atomic letter + booking, tanpa P11 |
| DS17 | Revision | clear instructions, editable/locked fields, diffs, version, reroute guard |
| DS18 | Optimizer | running/error/no-solution/stale results; no fake confidence/progress/approval |
| DS19 | Recovery | before/after, keep/review/replace, explicit approval impact; no automatic booking |
| DS20 | Cancellation | confirmed stays green while requested, release only after authorized decision |
| DS21 | Access scopes | cross faculty/gedung denied; no data flash on scope switch; super no approve |
| DS22 | Failure states | loading/error/empty/no-permission/stale/unknown explicit, retry preserves safe draft |
| DS23 | Responsive tables | 320–1920, action/label available, keyboard scroll; no page overflow |
| DS24 | Calendar a11y | legend, text states, agenda alternative, date keyboard nav, no drag-only |
| DS25 | Session expired | no private data in transition/cache, verify or login safe route |
| DS26 | Performance | lab baseline measured and reported; no heavy animation on low-end device |
| DS27 | Document preview | authorized only, expired URL fallback, historical watermark, no raw URL |
| DS28 | Browser back/forward | filters return; no duplicate submit; focus after route/step change |
| DS29 | Empty demo/long content | no invented count, no fabricated room photos, long text & filenames wrap |
| DS30 | State completeness | all PRD statuses have visual mapping and unknown fallback; no color-only meaning |

### 18.3 Definition of done

A screen is design-ready when: ID and route match PRD; role/scope guard annotated; desktop + mobile layouts documented; tokens rather than arbitrary styles; default, loading, empty, error, disabled, stale and permission states as applicable; action target, modal and navigation outcome documented; keyboard/focus and motion fallback specified; business-specific labels verified. A screen is implementation-ready when contracts are agreed, fixture story covers state variations, API and server permission verified by backend team. A screen is done when QA runs actual browser tests (including axe or equivalent plus manual keyboard/screen reader), PRD business acceptance tests pass, screenshots reviewed at breakpoints, and no critical contrast/privacy/authorization bugs remain. Static spec checks below do not substitute for these runtime tests.

## 19. Open decisions dan verification report

### 19.1 Design decisions untuk direview tim

| Decision | Default yang diusulkan | Status |
|---|---|---|
| Brand palette | Teal #0F766E + slate, info blue, semantic colors | Usulan design; konfirmasi tim |
| Typography | Plus Jakarta Sans + Inter, monospace system | Usulan design; pastikan build font berhasil |
| Theme | Light-only MVP, no dark toggle | Scope recommendation |
| Glass | Navbar, hero preview, limited overlays; data surfaces solid | Usulan design; uji kontras composite |
| Motion | Motion for React, local exit + route entrance | Usulan implementation; versi/fallback perlu test |
| Logo | Wordmark + konsep floorplan/path; belum asset final | Open |
| Foto fasilitas | Asset resmi/berizin atau placeholder jujur | Open, belum ada asset kampus |
| Calendar default | Week desktop, day/agenda mobile | Usulan; validasi user task |
| UI primitives | Native + accessible headless primitives; library final tim | Open |
| Final approval/review rules | Ikuti PRD; perubahan material review ulang default | Pending validation SOP |
| Real deployment | Demo simulated; tidak asumsi integrasi kampus | PRD baseline |

### 19.2 Scope checks

Pemeriksaan statis dilakukan terhadap `prd-frontend.md` yang tersedia bersama dokumen ini: ID halaman, registry modal, ID proses bisnis, enum status, navbar/sidebar, serta aturan keamanan dan approval utama. Detail pemeriksaan rasio kontras ada di bawah. Ini tidak menyatakan desain sudah dirender, diuji pada browser, atau disetujui kampus.

| Pemeriksaan | Hasil |
|---|---|
| Page registry | 60/60, tanpa ID duplikat atau hilang; route yang tercantum di heading PRD cocok |
| Modal registry | 38/38, tanpa duplikat atau hilang |
| Business flow registry | 12/12, tanpa duplikat atau hilang |
| Status mapping | 24/24 pasangan field/enum PRD terwakili |
| Cross-reference | Tidak ditemukan ID halaman/modal/flow yang tidak didefinisikan PRD |
| Code fences | Jumlah pembuka/penutup genap; belum dikompilasi |
| Review semantik | Dua tahap umum, satu tahap fakultas, tracking privat, scope admin, dan pending vs confirmed konsisten dengan aturan PRD yang ditinjau |

### 19.3 Static contrast verification

Rasio dihitung dari relative luminance sRGB menggunakan `(Llighter + 0.05)/(Ldarker + 0.05)`; batas diuji terhadap rasio sebelum pembulatan. 26/26 pasangan warna solid berikut memenuhi target yang tercantum.

| Pasangan | Foreground | Background | Rasio | Target | Hasil |
|---|---|---|---:|---:|---|
| Primary | `#FFFFFF` | `#0F766E` | 5.47:1 | 4.5:1 | Lulus |
| Primary hover | `#FFFFFF` | `#115E59` | 7.58:1 | 4.5:1 | Lulus |
| Primary pressed | `#FFFFFF` | `#134E4A` | 9.48:1 | 4.5:1 | Lulus |
| Heading | `#0F172A` | `#F8FAFC` | 17.06:1 | 4.5:1 | Lulus |
| Body secondary | `#475569` | `#F8FAFC` | 7.24:1 | 4.5:1 | Lulus |
| Muted pada putih | `#64748B` | `#FFFFFF` | 4.76:1 | 4.5:1 | Lulus |
| Muted pada canvas | `#64748B` | `#F8FAFC` | 4.55:1 | 4.5:1 | Lulus |
| Placeholder | `#475569` | `#FFFFFF` | 7.58:1 | 4.5:1 | Lulus |
| Danger button | `#FFFFFF` | `#B91C1C` | 6.47:1 | 4.5:1 | Lulus |
| Danger hover | `#FFFFFF` | `#991B1B` | 8.31:1 | 4.5:1 | Lulus |
| Danger pressed | `#FFFFFF` | `#7F1D1D` | 10.02:1 | 4.5:1 | Lulus |
| Disabled text (target desain) | `#475569` | `#E2E8F0` | 6.15:1 | 4.5:1 | Lulus |
| Success | `#166534` | `#ECFDF5` | 6.77:1 | 4.5:1 | Lulus |
| Warning | `#92400E` | `#FFFBEB` | 6.84:1 | 4.5:1 | Lulus |
| Danger | `#B91C1C` | `#FEF2F2` | 5.91:1 | 4.5:1 | Lulus |
| Info | `#1D4ED8` | `#EFF6FF` | 6.16:1 | 4.5:1 | Lulus |
| Neutral | `#475569` | `#F1F5F9` | 6.92:1 | 4.5:1 | Lulus |
| Revision | `#9A3412` | `#FFF7ED` | 6.88:1 | 4.5:1 | Lulus |
| Offer | `#6D28D9` | `#F5F3FF` | 6.48:1 | 4.5:1 | Lulus |
| Unavailable | `#334155` | `#E2E8F0` | 8.40:1 | 4.5:1 | Lulus |
| Focus pada putih | `#1D4ED8` | `#FFFFFF` | 6.70:1 | 3:1 | Lulus |
| Input border | `#64748B` | `#FFFFFF` | 4.76:1 | 3:1 | Lulus |
| Focus pada canvas | `#1D4ED8` | `#F8FAFC` | 6.41:1 | 3:1 | Lulus |
| Dark hero text / lightest stop | `#E2E8F0` | `#115E59` | 6.15:1 | 4.5:1 | Lulus |
| Selection | `#134E4A` | `#CCFBF1` | 8.41:1 | 4.5:1 | Lulus |
| Active nav | `#115E59` | `#F0FDFA` | 7.27:1 | 4.5:1 | Lulus |

Catatan: muted pada canvas hanya 4.55:1 sehingga tidak boleh diturunkan opacity-nya; gunakan slate-600 pada surface lebih gelap/berwarna atau saat ragu. Hasil ini hanya pasangan solid spesifik, bukan seluruh kombinasi warna, glass, gambar, chart, font rendering, focus adjacency, dan interaksi. Semua kombinasi baru wajib diperiksa ulang dengan alat contrast checker dan browser. Token dekoratif yang tidak memenuhi 4.5:1 tidak boleh menjadi teks biasa. Tidak ada klaim WCAG compliance hingga UI nyata diperiksa.

### 19.4 Release review checklist

- [ ] Product owner menyetujui brand, nama role dan ruang lingkup visual.
- [ ] Frontend lead mengunci versi Next.js, React, Motion, Tailwind (jika dipakai), dan primitives; contoh kode diadaptasi serta build/test.
- [ ] Backend lead mengonfirmasi allowed actions, state machine, sesi privat, assignment scope dan error mapping.
- [ ] Seluruh 60 page specifications dan 38 overlay memiliki desain/implementasi yang dapat ditelusuri ke ID PRD.
- [ ] QA menjalankan DS01–DS30 dan skenario bisnis PRD di browser nyata, termasuk keyboard/screen reader dan mobile.
- [ ] Glass contrast composite, reduced-motion, forced-colors, dan runtime performance terukur.
- [ ] Asset, foto dan copy tidak menyesatkan atau menampilkan data pribadi; demo diberi label jelas.
- [ ] Keputusan SOP yang masih terbuka tidak dipresentasikan sebagai aturan kampus yang sudah terverifikasi.

**End of design specification.** Jika PRD berubah, perbarui route registry, status mapping, modal references, flow choreography, tokens yang terdampak, dan verification report sebelum mengubah implementasi.
