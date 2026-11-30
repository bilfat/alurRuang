# AlurRuang PRD v2.1 (STACK 2026 M1 Frontend Prototype) + LOGAS Catalog & Impeccable UX Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans and superpowers:verification-before-completion to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Align the AlurRuang M1 pure-frontend prototype strictly with PRD v2.1 (`STACK 2026`), import all real campus rooms and room photography from `https://logas.id/booking/` (`public/images/rooms/*`), elevate visual craft per Impeccable rules, and preserve all 131 existing regression tests while adding comprehensive new tests for every PRD v2.1 acceptance criterion (T01–T08, FR-01–FR-08, FR-10 M1 simulation).

**Architecture:** Pure browser-local hybrid engine (`localStorage` + `IndexedDB` + `BroadcastChannel`, zero backend/database). All policy/state invariants (`MAHASISWA_MANDIRI` guard, `letter_approved_revision_id === active_revision_id` confirmation check, neutral recovery review status, `revision_id` in audit log, and M1 student simulation login isolation) live in deterministic TypeScript modules and React client components. Real `logas.id/booking/` room data and locally cached photos sit in a dedicated catalog module merged cleanly into `seed.ts` with provenance `source_label`.

**Tech Stack:** Next.js 15 App Router, React 19, TypeScript 5, Tailwind CSS v4 + CSS design tokens (`var(--...)`), Radix UI, Lucide icons, Motion, Vitest + React Testing Library.

## Global Constraints

- **Pure Frontend / M1 Prototype:** Zero real database, zero backend server, zero real Telkom University SSO integration, zero OR-Tools/AI claims.
- **No Raw Hex or PRD Codes in `src/`:** Never write hex colors (`#...`) or PRD markers (`P01`, `M01`, `D01`, etc.) in non-comment `.ts`/`.tsx` strings (`tests/hygiene-and-routes.test.ts`). Always use CSS variables `var(--...)`.
- **Impeccable Craft Floor:** Zero eyebrow kickers above headings, zero gradient text, zero one-sided border bars, full-border or tint callouts, clear focus rings, landscape `16:9`/`4:3` real room photos (`object-cover`), tabular numerals, contrast >= 4.5:1, zero horizontal overflow at `375px` / `768px` / desktop.
- **Preserve Existing Passing Tests:** Keep compatibility fixtures (`bld-gsg`, `room-gsg-utama`, `room-gsg-rapat`, `room-aud-utama`, etc.), admin sidebar item counts (`5, 7, 7, 7`), and demo login button labels intact.

---

### Task 1: Domain Types, Provenance, `revision_id` in Audit, Student Sim Session & LOGAS/TERRAS Real Catalog Data
**Files:**
- Modify: `src/types/domain.ts`, `src/lib/engine/audit.ts`, `src/lib/engine/db.ts`, `src/lib/ui/validators.ts`
- Create: `src/lib/engine/logas-catalog.ts`
- Modify: `src/lib/engine/seed.ts`

- [ ] Add `MAHASISWA_MANDIRI` to `ApplicantCategory`, add `source_label?: 'LOGAS_TERRAS_IMPORT' | 'SYNTHETIC'` to `Building` & `Room`, add `revision_id?: string | null` & `revision_number?: number | null` to `AuditLogEntry`, add `ConsultationInquiry` & `StudentSimProfile` types.
- [ ] Update `db.ts` schema (`consultationInquiries: ConsultationInquiry[]`) with safe migration default on load so existing localStorage payloads upgrade without resetting.
- [ ] Update `audit.ts` (`AppendAuditInput` & `appendAuditLog`) to store `revision_id` and `revision_number`.
- [ ] Build `src/lib/engine/logas-catalog.ts` containing all 42 real LOGAS/TERRAS rooms and buildings extracted from `https://logas.id/booking/` mapped to `/images/rooms/...` local assets, and wire them into `seed.ts` alongside the test-compatibility GSG/Auditorium/FIF/FEB fixtures (each enriched with real LOGAS photos).
- [ ] Write/update unit test verifying catalog import provenance, non-empty photos, and DB migration safety.

### Task 2: Engine Rules — FR-02 (`MAHASISWA_MANDIRI`), FR-05 (Neutral Recovery Doc Framing), FR-07 (`letter_approved_revision_id`), FR-08 (`revision_id` Audit) & FR-10 M1 (Student Simulation Auth)
**Files:**
- Modify: `src/lib/engine/state-machine.ts`, `src/lib/engine/recovery.ts`, `src/lib/engine/auth.ts`, `src/lib/api/public.ts`, `src/lib/api/admin.ts`, `src/lib/api/client.ts`, `src/lib/api/index.ts`

- [ ] **FR-07:** In `state-machine.ts` inside `LOGAS` `CONFIRM` branch, verify `app.approval_route === 'PUBLIC_TWO_STAGE' && app.letter_approved_revision_id !== app.active_revision_id` -> throw `ApiClientError(409, 'REVISION_MISMATCH', 'Konfirmasi ditolak: revisi pengajuan aktif berbeda dengan revisi surat yang telah disahkan DKKA/Ditmawa. Diperlukan peninjauan ulang sebelum konfirmasi slot.')`.
- [ ] **FR-02:** In `state-machine.ts` `createApplication`, reject `applicant.category === 'MAHASISWA_MANDIRI'` with `422 VALIDATION_ERROR` (after simulated fault checks), and add `submitConsultationInquiry` API/engine method that saves strictly to `db.consultationInquiries` (never `db.applications`).
- [ ] **FR-05:** Add explicit neutral summary/doc review note helper in `recovery.ts` (`"Perlu peninjauan dokumen — ketentuan koreksi/paraf vs surat baru belum ditetapkan secara otomatis; menunggu pemeriksaan petugas DKKA/ASUS."`) while keeping existing `DocumentImpactKind` compatibility where tested.
- [ ] **FR-08:** Attach `revision_id` and `revision_number` to all application audit entries in `state-machine.ts` and `recovery.ts`.
- [ ] **FR-10 (M1):** Implement client-side Student Simulation session helpers in `auth.ts` + `api.auth` (`loginStudentDemo`, `logoutStudentDemo`, `getStudentDemoSession`) with 3 realistic synthetic profiles (Pengurus UKM, Pengurus Ormawa, Mahasiswa Mandiri), ensuring ZERO elevation to admin/DKKA/LOGAS/FACULTY privileges.
- [ ] Add failing TDD tests in `tests/engine/prd-v21-compliance.test.ts`, confirm RED then implement -> GREEN.

### Task 3: Simulation Banners (FR-01), Standardized DKKA/ASUS Copy (FR-03), Honest Optimizer Copy (FR-06), Neutral Recovery & Audit UI (FR-05, FR-08)
**Files:**
- Create: `src/components/shell/SimulationBanner.tsx`
- Modify: `src/lib/ui/status-map.ts`, `src/components/applications/applicant-helpers.ts`, `src/components/applications/PrivateDetailView.tsx`, `src/components/applications/TrackingResultsView.tsx`, `src/components/applications/AdminApplicationDetail.tsx`, `src/components/applications/RecoveryComparisonView.tsx`, `src/components/conflicts/OptimizerWorkspace.tsx`, `src/components/super/AuditLogViewer.tsx` (or audit viewer file)
- Modify: `src/app/(public)/layout.tsx`, `src/app/admin/(protected)/layout.tsx`, `src/components/applications/BookingWizard.tsx`, `src/components/overlays/modals/SubmitConfirmModal.tsx`, `src/app/(public)/panduan/page.tsx`

- [ ] Render `SimulationBanner` prominently at top of Public Portal shell and Admin Protected workspace shell (`Mode demo. Ketersediaan dan pengajuan menggunakan data simulasi lokal, belum tersinkron dengan sistem kampus (LOGAS/TERRAS).`).
- [ ] Add explicit submission simulation disclaimer inside `BookingWizard` Step 5 & `SubmitConfirmModal`.
- [ ] Update `status-map.ts`, `PrivateDetailView.tsx`, `TrackingResultsView.tsx`, `AdminApplicationDetail.tsx`, `HomePage`, and `Panduan` with consistent **DKKA/Ditmawa** and **ASUS/LOGAS** naming + explicit post-ACC message: `"Surat telah disahkan oleh DKKA/Ditmawa. Alokasi ruangan belum dikonfirmasi oleh ASUS."`
- [ ] Update `OptimizerWorkspace.tsx` to eliminate `"server"` wording and state honestly: `"Alternatif dihitung oleh algoritme pencarian lokal berdasarkan data simulasi."` with clear criteria list (kapasitas, perlengkapan, rentang waktu `[mulai, selesai)`, tingkat konflik).
- [ ] Update `RecoveryComparisonView.tsx` to display neutral `"Perlu peninjauan dokumen"` framing alongside `Versi 1` / `Versi 2` diff.
- [ ] Display `revision_number`/`revision_id` cleanly in audit log & detail timeline + explicit note that timestamps do NOT act as an automatic *first-come first-served* rule.

### Task 4: Jalur Mahasiswa Mandiri (FR-02), Login Mahasiswa Simulasi (FR-10 M1), Unified Discovery + Real Photos (FR-04 + `logas.id/booking/` + Impeccable Craft)
**Files:**
- Create: `src/components/auth/StudentSimMenu.tsx` (or modal/drawer in overlays)
- Modify: `src/components/shell/PublicNavbar.tsx`, `src/components/applications/BookingWizard.tsx`, `src/components/applications/TrackingLookup.tsx`, `src/app/(public)/page.tsx`, `src/components/facilities/FacilityCatalog.tsx`, `src/components/facilities/FacilityCard.tsx`, `src/components/facilities/FacilityDetailView.tsx`, `src/components/calendar/CalendarWorkspace.tsx`, `src/app/globals.css`

- [ ] Implement **Mahasiswa Mandiri (FR-02)** flow in `BookingWizard` (quick selector + Step 2 `MAHASISWA_MANDIRI` category): immediately shows Consultation Panel (`"Hubungi unit pengelola fasilitas/ASUS untuk memverifikasi ketentuan pemohon mandiri."`, zero invented contact numbers/SLA) + simulated **"Formulir Permintaan Informasi Konsultasi ASUS"** that records inquiry locally without entering approval/booking queues.
- [ ] Add **"Masuk Mahasiswa (Simulasi)"** control in `PublicNavbar`, `/lacak`, and `BookingWizard`: allows switching between synthetic student profiles (*Pengurus UKM*, *Anggota Ormawa*, *Mahasiswa Mandiri*) with honest M1 disclaimer badge (*bukan SSO resmi*), auto-filters `"Pengajuan Saya (Simulasi)"` in `/lacak`, and respects `MAHASISWA_MANDIRI` restriction in wizard.
- [ ] Upgrade **Beranda**, **Katalog Fasilitas**, **Detail Ruangan**, and **Kalender** (`FR-04` + Impeccable craft):
  - Display real `logas.id/booking/` campus & room photos with clean `aspect-[16/9]` / `aspect-[16/10]` framing, zero stretched crops, crisp overlays, and subtle provenance indicator (*Data katalog & foto referensi LOGAS/TERRAS · Status simulasi*).
  - Unify catalog search + date/time WIB check + three clear simulation availability badges (*"Tersedia menurut simulasi"*, *"Ada permintaan pending (belum terkunci)"*, *"Sudah dikonfirmasi / tidak tersedia"*).
  - Apply Impeccable craft polish (custom scrollbar & selection polish in CSS, zero eyebrow kickers, verified mobile `375px` / `768px` / desktop grid balance).

### Task 5: Full Verification (TDD Tests + Typecheck + Lint + Build + Live Visual/UI Inspection)
**Files:**
- Create: `tests/engine/prd-v21-compliance.test.ts`, `tests/unit/prd-v21-ui.test.tsx`

- [ ] Run full automated verification:
  - `npm run typecheck`
  - `npm run lint`
  - `npm run test`
  - `npm run build`
- [ ] Verify rendered UI & responsive behavior if headless/live server check is available, fix any findings, and rerun verification cleanly before final report.
