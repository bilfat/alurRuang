# AlurRuang Frontend Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the complete, fully working frontend-only **AlurRuang** campus facility booking portal in Next.js App Router + Motion for React (`motion/react`), covering all 60 page specifications, 38 non-stacking modals/drawers, 12 business flows, 5 access roles, and 24 status enums under strict production-like simulation.

**Architecture:** Hybrid Frontend-Only Engine (**Opsi C**): all UI calls a typed API client (`src/lib/api/*`) mirroring PRD §18.2 envelopes and HTTP error semantics (`200/400/401/403/404/409/422/429/500`), backed by a deterministic in-browser engine (`localStorage` relational persistence + `BroadcastChannel` multi-tab sync + `IndexedDB` binary PDF/photo blob storage + Web Crypto SHA-256 auth/token hashing + deterministic TypeScript constraint optimizer). UI pairs a single non-stacking Radix + Motion `OverlayHost` (plus slide-over drawers for quick master CRUD) with all 60 full Next.js App Router routes and canonical `docs/design.md` CSS tokens.

**Tech Stack:** Next.js (App Router, standard runtime — not `output: 'export'`), React, TypeScript (strict), Tailwind CSS v4 mapped to `src/styles/tokens.css`, `motion` (`motion/react`), Radix UI (`@radix-ui/react-dialog`, `@radix-ui/react-tabs`, `@radix-ui/react-popover`, `@radix-ui/react-dropdown-menu`, `@radix-ui/react-tooltip`, `@radix-ui/react-switch`, `@radix-ui/react-checkbox`), `lucide-react`, `zod`, `vitest`, `@testing-library/react`.

**Spec:** `docs/superpowers/specs/2026-11-29-alurruang-frontend-design.md` (with normative product & visual references `docs/prd-frontend.md` and `docs/design.md`).

## Global Constraints

- **Standard Next.js runtime, frontend-only:** Zero external database or backend server; runs on `next dev` / `next start` / Vercel standard runtime (NOT `output: 'export'`) so `src/middleware.ts` and runtime-created dynamic `[id]` routes work on refresh/deep-link.
- **Zero PRD markers in visible UI:** Never render `P01`–`P16`, `A01`–`A04`, `X01`–`X03`, `D01`–`D06`, `L01`–`L12`, `F01`–`F12`, `S01`–`S07`, `M01`–`M38`, or `B01`–`B12` in any visible text, label, heading, badge, tooltip, or aria-label; record them strictly as code comments (`// PRD Ref: ...`).
- **Strict simulation — zero demo shortcuts/controls in UI:** No quick-login, role-switcher, seed-reset button, or fault-injection toggle anywhere in UI (including `/admin/super/konfigurasi` *Mode Demo*, which is strictly read-only). Seed credentials live only in `docs/seed-credentials.md`; QA reset/fault injection lives only in `src/lib/engine/test-hooks.ts` (`window.__alurRuangQA`).
- **Canonical `docs/design.md` design system:** Light-only theme; `src/styles/tokens.css` exact sRGB palette (`#0F766E` Teal primary, `#F8FAFC` canvas, `#0F172A` heading); `Plus Jakarta Sans` + `Inter` + monospace; `tabular-nums`; selective glassmorphism on public sticky navbar, hero preview, and modal backdrop only (solid `#FFFFFF` on tables, forms, calendars, modal bodies); WCAG 2.2 AA contrast.
- **Strict status separation:** `letter_status: APPROVED` uses **Info Blue** (`#EFF6FF`/`#1D4ED8`, `FileCheck`, *"Surat disetujui"*); `booking_status: CONFIRMED` uses **Success Green** (`#ECFDF5`/`#166534`, `CalendarCheck`, *"Booking terkonfirmasi"*). Never use green for ACC or label ACC as booked; always display status icon + full Indonesian text.
- **Motion with accessibility:** Use `motion/react` wrapped in `<MotionConfig reducedMotion="user">` + `useReducedMotion()`. Local `AnimatePresence` enter/exit on wizard steps, tabs, accordions, modals, drawers, toasts, and calendar grid crossfade; `PageEnter` in segment `template.tsx` without remounting persistent shells or delaying errors/auth redirects.
- **Responsive auto-layout (320px–1920px):** Zero page-wide horizontal overflow; `min-width: 0` on flex/grid children; touch targets `≥44px`; mobile input font-size `≥16px`; stacked card list `<768px` for admin tables; Day/Agenda default calendar on mobile; full-screen sheet for long dialogs `≤639px` with `env(safe-area-inset-bottom)`.
- **Explicit WIB timezone & interval math:** All displayed dates/times formatted via `Asia/Jakarta` (`DD MMM YYYY, HH.mm–HH.mm WIB`); intervals are half-open `[start, end)`.
- **Non-stacking overlays:** Exactly one modal/drawer active at a time via `OverlayHost`; transitions replace the active overlay cleanly while preserving return state/focus.
- **UI/UX craft pipeline:** Apply `.agent/skills/impeccable` (`craft-floor.md`, `mode-persuade.md`, `mode-operate.md`, `mode-read.md`, `audit.md`, `polish.md`) alongside `antislop-ui`, `antislop-human`, and `antislop-layoutmobile` on every UI surface.

## Review Focus

1. **Cross-tab stale version race (`409 STALE_VERSION`):** Two reviewers/sessions open the same application at `version: 1`; one commits a decision (`version: 2`); the second submits with `expected_version: 1` → engine rejects with `409`, UI opens M20 without overwriting or silently retrying. *(Pinned in Task 2 & Task 6)*
2. **LOGAS pre-stage-2 privacy isolation:** A public application is `PENDING_REVIEW` or `APPROVED` + `NOT_SUBMITTED`; LOGAS views inbox, conflicts, or opens direct `/admin/logas/pengajuan/[id]` → hidden from inbox, shown only as non-selectable anonymous count in conflicts, direct detail returns `403`. *(Pinned in Task 2 & Task 7)*
3. **Cross-unit material recovery rerouting & access revocation:** Applicant recovers a Faculty FIF application to Public GSG (or Public → Faculty) → `letter_status` resets to `PENDING_REVIEW`, `booking_status` adapts to new route (`NOT_SUBMITTED` vs `PENDING`), old approval remains historical, and old unit loses document access while retaining redacted audit metadata. *(Pinned in Task 2 & Task 5)*
4. **DOM hygiene (zero PRD markers & zero demo controls):** Rendered components and pages contain zero PRD codes (`P01`, `D01`, `M01`, `B01`, etc.) in user-facing text and zero demo quick-login/reset buttons anywhere in the app. *(Pinned in Task 10)*
5. **Half-open `[start, end)` adjacency & derived past-time expiry:** Adjacent `08:00–10:00` and `10:00–12:00` WIB slots succeed with `buffer = 0` and conflict with `buffer = 15`; a confirmed booking past its end time displays derived *"Waktu peminjaman berakhir"* without permitting cancellation, and expired pending applications leave active demand. *(Pinned in Task 1 & Task 2)*

---

## File Structure Map

- **Config & Styles:** `package.json`, `tsconfig.json`, `next.config.ts`, `vitest.config.ts`, `src/styles/tokens.css`, `src/app/globals.css`, `src/middleware.ts`
- **Types & UI Helpers:** `src/types/domain.ts`, `src/lib/ui/status-map.ts`, `src/lib/ui/date-time.ts`, `src/lib/ui/validators.ts`, `src/lib/ui/permissions.ts`
- **Local Engine (`src/lib/engine/`):** `db.ts`, `blob-store.ts`, `auth.ts`, `availability.ts`, `state-machine.ts`, `recovery.ts`, `optimizer.ts`, `audit.ts`, `seed.ts`, `test-hooks.ts`
- **Typed API Client (`src/lib/api/`):** `client.ts`, `public.ts`, `guest.ts`, `auth.ts`, `admin.ts`, `super.ts`, `documents.ts`, `index.ts`
- **Motion & Core UI (`src/components/motion/`, `src/components/ui/`):** Motion wrappers + full reusable design system components (`Button`, `Input`, `Select`, `DateTimePicker`, `FileUpload`, `Tabs`, `DataTable`, `StatusBadge`, `ConflictBadge`, `Timeline`, `Stepper`, `DocumentCard`, `AlertBanner`, `EmptyState`, `ErrorState`, `Skeleton`, etc.)
- **Overlays & Shells (`src/components/overlays/`, `src/components/shell/`):** Non-stacking `OverlayHost`, `ToastHost`, all 38 modal/drawer panels, `PublicNavbar`, `PublicFooter`, `AdminSidebar`, `AdminTopbar`, `ScopeSelector`, `MobileNavDrawer`, `MobileFilterDrawer`
- **Feature Modules (`src/components/{facilities,calendar,applications,conflicts,super}/`):** Shared dual-mode components rendered inside both slide-over drawers and full routes
- **App Routes (`src/app/`):** All 60 page specifications mapped across `(public)/*`, `admin/(auth)/*`, `admin/(protected)/{ditmawa,logas,fakultas,super,profil}/*`, `403`, `not-found`, `error`
- **Docs & Tests:** `docs/seed-credentials.md`, `tests/unit/*`, `tests/engine/*`, `tests/hygiene-and-routes.test.ts`

---

### Task 1: Project Scaffold, Design Tokens, Motion Primitives & Core UI Library

**Files:**
- Create: `package.json`, `tsconfig.json`, `next.config.ts`, `vitest.config.ts`, `postcss.config.mjs`
- Create: `src/styles/tokens.css`, `src/app/globals.css`, `src/app/layout.tsx`
- Create: `src/types/domain.ts`
- Create: `src/lib/ui/status-map.ts`, `src/lib/ui/date-time.ts`, `src/lib/ui/validators.ts`, `src/lib/ui/permissions.ts`
- Create: `src/components/motion/content-transition.tsx`
- Create: `src/components/ui/index.ts` (and focused primitives: `button.tsx`, `inputs.tsx`, `file-upload.tsx`, `badges.tsx`, `feedback.tsx`, `cards.tsx`, `data-table.tsx`, `navigation.tsx`, `stepper-timeline.tsx`, `document-card.tsx`, `date-time-picker.tsx`)
- Test: `tests/unit/status-and-datetime.test.ts`

**Interfaces:**
- Consumes: `docs/design.md` §2–§10 & §15.3 tokens; `docs/prd-frontend.md` §4 & §15 rules.
- Produces:
  - `src/types/domain.ts`: `RoleCode`, `FacilityType`, `LetterStatus`, `BookingStatus`, `ConflictState`, `CancellationStatus`, `RequestLifecycle`, `OfferStatus`, `JobStatus`, `SolverStatus`, `DocumentImpactKind`, `Unit`, `Building`, `Room`, `RoomPolicy`, `Application`, `ApplicationRevision`, `ApplicationDocument`, `DecisionRecord`, `CalendarEntry`, `ConflictGroup`, `OptimizationJob`, `AlternativeOffer`, `AdminAccount`, `AdminAssignment`, `AuditLogEntry`, `GlobalConfig`, `ApiError`, `PaginatedResponse<T>`, `DetailResponse<T>`
  - `src/lib/ui/status-map.ts`: `getStatusPresentation(kind, value)`, `resolvePrimaryApplicantStatus(app, nowIso)`
  - `src/lib/ui/date-time.ts`: `formatWibDate(iso)`, `formatWibInterval(startIso, endIso)`, `intervalsOverlap(aStart, aEnd, bStart, bEnd, bufferMinutes?)`, `isPastEndTime(endIso, nowIso?)`
  - `src/lib/ui/validators.ts`: `applicantSchema`, `eventSchema`, `buildingSchema`, `roomSchema`, `roomPolicySchema`, `blockSchema`, `externalScheduleSchema`, `decisionSchema`
  - `src/components/motion/content-transition.tsx`: `MotionProvider`, `PageEnter`, `StepTransition`, `PanelPresence`, `AccordionContent`
  - `src/components/ui/*`: All reusable accessible primitives wired to `tokens.css` variables.

- [ ] **Step 1: Initialize Next.js App Router project & install dependencies**

Initialize Next.js (App Router, TypeScript strict, Tailwind CSS, ESLint, `src/` directory) inside `d:\website latihan\alurRuang` without overwriting `docs/` or `.agent/`. Install `motion`, `lucide-react`, `zod`, `@radix-ui/react-dialog`, `@radix-ui/react-tabs`, `@radix-ui/react-popover`, `@radix-ui/react-dropdown-menu`, `@radix-ui/react-tooltip`, `@radix-ui/react-checkbox`, `@radix-ui/react-switch`, plus dev dependencies `vitest`, `@vitejs/plugin-react`, `jsdom`, `@testing-library/react`, `@testing-library/jest-dom`, `fake-indexeddb`. Configure `vitest.config.ts` with `@/*` path alias matching `tsconfig.json`.

- [ ] **Step 2: Write `src/styles/tokens.css`, `src/app/globals.css`, and `src/types/domain.ts`**

Copy canonical light-theme CSS variables verbatim from `docs/design.md` §15.3 into `src/styles/tokens.css`, add glassmorphism fallback rules (`@supports`, `prefers-reduced-transparency`, `forced-colors`, `prefers-reduced-motion`) and base accessible styles from §15.4 in `src/app/globals.css`, and map Tailwind theme tokens to CSS variables. Define all domain entities, status enums, API envelopes, and capability flags in `src/types/domain.ts`.

- [ ] **Step 3: Write failing unit tests for status mapping, WIB interval math, and validators**

Create `tests/unit/status-and-datetime.test.ts` asserting:
- `getStatusPresentation('letter', 'APPROVED')` returns tone `'info'` and label `'Surat disetujui'` (never `'success'`).
- `getStatusPresentation('booking', 'CONFIRMED')` returns tone `'success'` and label `'Booking terkonfirmasi'`.
- Unknown enum returns tone `'neutral'` and label `'Status belum diketahui'`.
- `resolvePrimaryApplicantStatus` enforces exact priority order from PRD §4.3 (`CLOSED` → `cancellation REQUESTED` → `CONFIRMED`/past-time → `REVISION_REQUIRED` → `SLOT_UNAVAILABLE` → `PENDING_REVIEW` → `APPROVED + NOT_SUBMITTED` → `booking PENDING`).
- `intervalsOverlap` treats `08:00–10:00` and `10:00–12:00` WIB as non-overlapping when `bufferMinutes = 0` and overlapping when `bufferMinutes = 15` (**Review Focus #5**).
- `isPastEndTime` returns `true` when `endIso <= nowIso` in WIB.
- `formatWibInterval` outputs `20 Des 2026, 08.00–10.00 WIB`.

- [ ] **Step 4: Run test to verify it fails**

Run: `npx vitest run tests/unit/status-and-datetime.test.ts`
Expected: FAIL (modules not implemented yet).

- [ ] **Step 5: Implement `status-map.ts`, `date-time.ts`, `validators.ts`, `permissions.ts`, motion primitives, and core UI library**

Implement the helper modules to pass all tests. Read `.agent/skills/impeccable/reference/craft-floor.md` before creating UI components, then build `src/components/motion/content-transition.tsx` (`MotionProvider` with `<MotionConfig reducedMotion="user">`, `PageEnter`, `StepTransition`, `PanelPresence`, `AccordionContent`) and all reusable components in `src/components/ui/` with ≥44px touch targets, semantic labels, tabular-nums, and responsive mobile card fallback in `DataTable`. Wire `src/app/layout.tsx` with `Plus_Jakarta_Sans` + `Inter` via `next/font/google` and skip link `#main-content`.

- [ ] **Step 6: Verify tests and TypeScript compilation pass**

Run: `npx vitest run tests/unit/status-and-datetime.test.ts && npx tsc --noEmit`
Expected: All tests PASS and 0 TypeScript errors.

---

### Task 2: Local Stateful Engine, Blob Store, Auth, Deterministic Optimizer, Seed Dataset & Typed API Layer

**Files:**
- Create: `src/lib/engine/db.ts`, `src/lib/engine/blob-store.ts`, `src/lib/engine/auth.ts`, `src/lib/engine/availability.ts`, `src/lib/engine/state-machine.ts`, `src/lib/engine/recovery.ts`, `src/lib/engine/optimizer.ts`, `src/lib/engine/audit.ts`, `src/lib/engine/seed.ts`, `src/lib/engine/test-hooks.ts`
- Create: `src/lib/api/client.ts`, `src/lib/api/public.ts`, `src/lib/api/guest.ts`, `src/lib/api/auth.ts`, `src/lib/api/admin.ts`, `src/lib/api/super.ts`, `src/lib/api/documents.ts`, `src/lib/api/index.ts`
- Create: `docs/seed-credentials.md`
- Test: `tests/engine/core-workflows.test.ts`, `tests/engine/optimizer-and-recovery.test.ts`

**Interfaces:**
- Consumes: `src/types/domain.ts`, `src/lib/ui/date-time.ts`, `src/lib/ui/validators.ts`.
- Produces:
  - `src/lib/api/index.ts`: `api` object with namespaced async methods matching PRD §18.2 (`api.public.*`, `api.guest.*`, `api.documents.requestAccess`, `api.auth.*`, `api.admin.*`, `api.super.*`) returning typed responses or throwing `ApiError`.
  - `src/lib/engine/db.ts`: `subscribeDb(listener)`, `getDbSnapshot()`, `resetDbToSeed()`.
  - `src/lib/engine/test-hooks.ts`: `registerQaHooks()` attaching `window.__alurRuangQA` (`resetSeed`, `setFault`, `clearFaults`, `setEmptyCatalog`).

- [ ] **Step 1: Write failing engine integration tests covering all business rules & Review Focus items #1, #2, #3, #5**

Create `tests/engine/core-workflows.test.ts` and `tests/engine/optimizer-and-recovery.test.ts` using `fake-indexeddb` asserting:
- **Public 2-stage flow (B02–B05):** Submit public app (idempotency prevents duplicate on retry) → `PENDING_REVIEW` + `NOT_SUBMITTED` → hidden from LOGAS inbox, visible only as anonymous aggregate count in LOGAS conflicts, direct LOGAS detail throws `403` (**Review Focus #2**) → Ditmawa ACC (`APPROVED` + `NOT_SUBMITTED`, calendar still not confirmed) → applicant submits to building (`APPROVED` + `PENDING`, appears in assigned GSG LOGAS inbox only, other-building LOGAS gets `403`) → LOGAS confirms atomically (`CONFIRMED`, calendar updated, conflicting pending flagged `SLOT_UNAVAILABLE`).
- **Faculty 1-stage atomic flow (B06):** Submit faculty FIF app → `PENDING_REVIEW` + `PENDING` → FIF approve changes both `APPROVED` and `CONFIRMED` in one call; when slot is blocked/confirmed, fails with `409` and leaves `letter_status` as `PENDING_REVIEW` (zero partial ACC); FEB admin gets `403`.
- **Stale concurrency race (Review Focus #1):** Mutating with outdated `expected_version` throws `409 STALE_VERSION`.
- **Revision & cross-unit recovery (B07, B08, Review Focus #3):** Material change resets `APPROVED` → `PENDING_REVIEW` while preserving historic decision/documents; Faculty FIF → Public GSG reroute changes `booking_status` to `NOT_SUBMITTED`, revokes FIF document access (`403` on active docs), keeps redacted audit log.
- **Deterministic Optimizer (B08, §16):** On seeded 5-event GSG conflict (Event A `CONFIRMED`, B room-flexible, C time-flexible, D rigid 480-cap, E pre-stage-2 anonymous): E is excluded from actionable targets; B and C receive feasible non-overlapping allocations respecting hard constraints; D appears in `unallocated` with specific constraint reason; Event A is untouched; stale `input_version` rejects offer creation with `409`.
- **Blocks, External schedules, Cancellation, Tracking & Super Admin guards (B09–B12, Review Focus #5):** Block/external rejects fixed overlap; confirmed cancel stays `CONFIRMED` while `REQUESTED` until admin approves; duplicate name+event lookup returns `MATCH_MULTIPLE` without PII; rate limit returns `429` with `retry_after`; Super Admin cannot call approval endpoints (`403`) and cannot deactivate last Super Admin or last admin of active unit (`409`); past-end booking exposes `is_past_end: true` and blocks cancellation; `test-hooks` triggers T20/T44/T50/T57 cleanly.

- [ ] **Step 2: Run engine tests to verify they fail**

Run: `npx vitest run tests/engine/`
Expected: FAIL (engine & API modules missing).

- [ ] **Step 3: Implement local engine modules (`db`, `blob-store`, `auth`, `availability`, `state-machine`, `recovery`, `optimizer`, `audit`, `seed`, `test-hooks`)**

Build each module cleanly per Spec §5.2 & §8:
- `db.ts`: `localStorage` key `alurruang:db:v1`, auto-seed on first read, `BroadcastChannel('alurruang-sync')` sync.
- `blob-store.ts`: `IndexedDB` `alurruang-files-v1` storing real `Blob` uploads + valid minimal synthetic PDF blobs for seeded applications; short-lived access token validation.
- `auth.ts`: Web Crypto salted SHA-256 password verification, `alurruang_admin_session` cookie (`SameSite=Lax`), 128-bit guest token generator + SHA-256 hash store, `sessionStorage` single-application guest session, single-use activation token redemption, sliding-window rate limiter (`429` + `retry_after`).
- `availability.ts`, `state-machine.ts`, `recovery.ts`, `optimizer.ts`, `audit.ts`: exact PRD rules & lexicographic backtracking solver on 30-min grid.
- `seed.ts`: exact synthetic dataset from Spec §8 (4 units, 6 active + 1 invited admin accounts, 5 buildings incl. 1 orphan, 9 rooms incl. 1 draft, 16 applications covering every status & 5-event GSG conflict & duplicate tracking pair, blocks, external schedules, offers, audit entries).
- `test-hooks.ts`: programmatic `resetSeed` + fault injection for T20, T44, T50, T57 (zero UI exposure).

- [ ] **Step 4: Implement typed `src/lib/api/*` client layer and `docs/seed-credentials.md`**

Wire `public.ts`, `guest.ts`, `auth.ts`, `admin.ts`, `super.ts`, `documents.ts`, and `index.ts` over the engine with realistic lightweight latency (`~140ms`, bypassed in test env `NODE_ENV === 'test'`). Document all seeded test accounts, private access codes, and the single-use activation token URL in `docs/seed-credentials.md`.

- [ ] **Step 5: Run all engine & unit tests and typecheck**

Run: `npx vitest run && npx tsc --noEmit`
Expected: All unit & engine tests PASS, 0 TypeScript errors.

---

### Task 3: Centralized Overlay Manager (Core Modals), Shells, Middleware, Auth & System Pages

**Files:**
- Create: `src/components/overlays/OverlayContext.tsx`, `src/components/overlays/OverlayHost.tsx`, `src/components/overlays/ToastContext.tsx`
- Create: `src/components/overlays/modals/` (`DocumentViewerModal.tsx` [M01], `ConflictWarningModal.tsx` [M02], `GuestVerifyModal.tsx` [M05], `AccessHelpModal.tsx` [M06], `LogoutModal.tsx` [M07], `DeactivateConfirmModal.tsx` [M17], `StaleConflictModal.tsx` [M20], `DirtyGuardModal.tsx` [M23], `FileReplaceModal.tsx` [M25], `ChangePasswordModal.tsx` [M27], `ReadonlyReferenceModal.tsx` [M28], `PolicyDiffModal.tsx` [M31])
- Create: `src/components/shell/PublicNavbar.tsx`, `src/components/shell/PublicFooter.tsx`, `src/components/shell/AdminSidebar.tsx`, `src/components/shell/AdminTopbar.tsx`, `src/components/shell/MobileNavDrawer.tsx` [M30], `src/components/shell/MobileFilterDrawer.tsx`
- Create: `src/middleware.ts`
- Create: `src/app/(public)/layout.tsx`, `src/app/(public)/template.tsx`
- Create: `src/app/admin/(auth)/layout.tsx`, `src/app/admin/(auth)/login/page.tsx` [A01], `src/app/admin/(auth)/aktivasi/page.tsx` [A02]
- Create: `src/app/admin/(protected)/layout.tsx`, `src/app/admin/(protected)/template.tsx`, `src/app/admin/(protected)/page.tsx` [A04], `src/app/admin/(protected)/profil/page.tsx` [A03]
- Create: `src/app/403/page.tsx` [X01], `src/app/not-found.tsx` [X02], `src/app/error.tsx` [X03]
- Modify: `src/app/layout.tsx` (wrap with `ToastProvider`, `OverlayProvider`, `OverlayHost`, and register `registerQaHooks()`)

**Interfaces:**
- Consumes: `src/lib/api/*`, `src/components/ui/*`, `src/components/motion/*`.
- Produces:
  - `useOverlay()`: `{ openOverlay(type, props), replaceOverlay(type, props), closeOverlay(), registerModal(type, Component) }` (single non-stacking dialog/drawer manager).
  - `useToast()`: `{ toast({ tone, title, message }) }`.
  - `useAdminSession()`: `{ account, activeScopeId, setActiveScopeId, refreshSession, counts }` inside `AdminShell`.

- [ ] **Step 1: Implement `ToastContext`, `OverlayContext`, and non-stacking `OverlayHost`**

Use Radix Dialog + `motion/react` `AnimatePresence` so only one overlay renders at any time; `replaceOverlay` transitions smoothly between panels (e.g., M05 → M06, M33 → M18, M16 → M15/M24/M17) while keeping return focus. Long forms become full-screen sheets on `≤639px` with sticky footer and `env(safe-area-inset-bottom)`. Disable backdrop/ESC dismiss while an overlay mutation is in-flight.

- [ ] **Step 2: Implement the 12 core shared modals (`M01, M02, M05, M06, M07, M17, M20, M23, M25, M27, M28, M31`)**

Every modal file starts with `// PRD Ref: Mxx — ...` and never displays `Mxx` in UI text. `M01` fetches short-lived authorized blob URL via `api.documents.requestAccess`, renders PDF iframe/image zoom with safe download fallback. `M05` validates private access code without exposing PII and supports switching to `M06`.

- [ ] **Step 3: Implement `PublicShell`, `AdminShell`, `MobileNavDrawer` (`M30`), and `MobileFilterDrawer`**

- `PublicNavbar`: sticky frosted glass desktop (`≥1200px` full links: Beranda, Fasilitas, Kalender, Lacak Pengajuan, Panduan, primary CTA *Ajukan Peminjaman*, subtle *Login Petugas*); `<1200px` logo + compact CTA + 44px hamburger opening right-side `M30`. Zero applicant login/avatar.
- `PublicFooter`: solid `#F1F5F9`, links Panduan, Privasi, Login Petugas, and honest *"Mode Simulasi — Data contoh untuk pengujian prototipe"* notice.
- `AdminSidebar`: white `248px` (collapsible `72px` with tooltips & aria-labels, preference persisted locally), role-specific menu items & Lucide icons from `design.md` §7.3, server-computed actionable counter badges (skeleton until loaded, never fake `0`), Profil & Keluar (`M07`) at bottom. `<1024px` renders via left-side `M30`.
- `AdminTopbar`: `64px`, breadcrumb with return-filter support, `ScopeSelector` for LOGAS buildings & Fakultas units (resetting incompatible filters & closing detail overlays on scope switch with `M23` dirty check), avatar initials dropdown.

- [ ] **Step 4: Implement `src/middleware.ts` and Auth/System routes (`A01–A04`, `X01–X03`)**

- `middleware.ts`: redirects unauthenticated `/admin/*` (excluding `/admin/login` and `/admin/aktivasi`) to `/admin/login?next=<safe_internal_path>`, rejecting external URLs in `next`.
- `A01` (`/admin/login`): split 45/55 desktop, form-only mobile, email/password + show/hide + generic auth errors + `429` handling + `M06` admin help; zero self-register or demo buttons.
- `A02` (`/admin/aktivasi`): reads `#token=...`, strips token from URL via `history.replaceState`, validates one-time token, sets new password, redirects to `/admin/login`.
- `A03` (`/admin/profil`): role-aware shell, editable display name, readonly email/role/scope, change password (`M27`), logout (`M07`), dirty guard (`M23`).
- `A04` (`/admin`): verifies active session and replaces route to `/admin/ditmawa`, `/admin/logas`, `/admin/fakultas`, or `/admin/super` (or `/403` if missing required scope, allowing LOGAS with `manage_public_buildings` to onboard).
- `X01` (`/403`), `X02` (`not-found.tsx`), `X03` (`error.tsx`): generic safe copy, zero resource disclosure or stack traces, safe return CTAs.

- [ ] **Step 5: Verify build & TypeScript check**

Run: `npx tsc --noEmit && npm run lint`
Expected: 0 TypeScript and ESLint errors.

---

### Task 4: Public Discovery — Beranda, Katalog, Detail Fasilitas, Kalender, Panduan & Privasi (`P01–P04`, `P15–P16`, `M04`)

**Files:**
- Create: `src/components/facilities/GeometricFacilityPlaceholder.tsx`, `src/components/facilities/FacilityCard.tsx`, `src/components/facilities/FacilityCatalog.tsx`, `src/components/facilities/FacilityDetailView.tsx`
- Create: `src/components/calendar/CalendarWorkspace.tsx`, `src/components/overlays/modals/PublicSlotModal.tsx` [M04]
- Create: `src/app/(public)/page.tsx` [P01], `src/app/(public)/fasilitas/page.tsx` [P02], `src/app/(public)/fasilitas/[slug]/page.tsx` [P03], `src/app/(public)/kalender/page.tsx` [P04], `src/app/(public)/panduan/page.tsx` [P15], `src/app/(public)/privasi/page.tsx` [P16]

**Interfaces:**
- Consumes: `api.public.*`, `useOverlay`, `CalendarWorkspace`, `GeometricFacilityPlaceholder`, `MobileFilterDrawer`.
- Produces:
  - `CalendarWorkspace({ mode: 'public' | 'ditmawa' | 'logas' | 'faculty', scopeIds?, initialRoomId?, onSlotClick, onEventClick })` — reusable across `P04`, `D04`, `L04`, `F04` with Day/Week/Month desktop + Day/Agenda mobile, explicit WIB labels, legend text+icons, anonymous public rendering, and pending overlay support.
  - `FacilityDetailView({ slug, embeddedInModal? })` — reusable for quick-view modal and full `/fasilitas/[slug]` page.

- [ ] **Step 1: Build `GeometricFacilityPlaceholder`, `FacilityCard`, `FacilityCatalog`, and `FacilityDetailView`**

Apply `impeccable` `mode-persuade.md` for P01 and `mode-operate.md` for P02–P04. `GeometricFacilityPlaceholder` renders crisp architectural teal-slate SVG floorplan art (never fake campus photos). `FacilityCard` supports Quick-View modal (`M28`/preview) alongside full detail link (`P03`) and conditional *Ajukan* CTA (`P05` with prefilled room/slot, warning via `M02` if pending).

- [ ] **Step 2: Build shared `CalendarWorkspace` and `PublicSlotModal` (`M04`)**

Implement 30-minute visual increments, half-open `[start, end)` slot badges (Available, Pending dashed amber with anonymous count, Confirmed solid green stripe, Blocked/External diagonal gray hatch, Unknown skeleton), keyboard-operable agenda list, and view crossfade (`120ms`). Clicking public slot opens `M04` → `P05` (via `M02` if pending) or `P03`. Never render applicant/event PII in public mode.

- [ ] **Step 3: Implement `P01`, `P02`, `P03`, `P04`, `P15`, and `P16` pages**

- `P01` (`/`): Light gradient hero 7/5 split with live safe availability preview card, quick search redirecting to `/fasilitas` with non-sensitive query params, 2-category cards (Umum / Fakultas), clear 2-path *Cara Kerja* diagram, conflict/recovery explanation, FAQ preview, empty-catalog state handling (T57).
- `P02` (`/fasilitas`): Sticky filter bar (desktop) + `MobileFilterDrawer` (mobile), dependent faculty/building dropdowns, capacity, amenities, optional date/time availability check, URL-synced non-sensitive filters, 3/2/1 responsive grid, pagination.
- `P03` (`/fasilitas/[slug]`): Gallery (`M01`), metadata, policy & required documents, approval route disclosure, embedded slot picker + sticky action card; inactive room shows unavailable notice; invalid slug triggers `notFound()`.
- `P04` (`/kalender`): Shared `CalendarWorkspace` in `'public'` mode with facility filters.
- `P15` (`/panduan`) & `P16` (`/privasi`): `mode-read.md` max `720px` prose, keyboard-accessible animated accordions, TOC anchors, simulation & policy version disclosure.

- [ ] **Step 4: Verify TypeScript & lint**

Run: `npx tsc --noEmit && npm run lint`
Expected: PASS with 0 errors.

---

### Task 5: Public Wizard, Receipt, Tracking & Private Applicant Portal (`P05–P14`, `M03, M11, M12, M19, M21, M29`)

**Files:**
- Create: `src/components/overlays/modals/` (`SubmitConfirmModal.tsx` [M03], `RevisionSubmitModal.tsx` [M11], `BuildingSubmitModal.tsx` [M12], `RecoveryApplyModal.tsx` [M19], `CancelRequestModal.tsx` [M21], `DeclineOfferModal.tsx` [M29])
- Create: `src/components/applications/` (`BookingWizard.tsx`, `TrackingLookup.tsx`, `PrivateDetailView.tsx`, `RevisionForm.tsx`, `SubmitBuildingView.tsx`, `AlternativesListView.tsx`, `RecoveryComparisonView.tsx`, `ProofDocumentsView.tsx`)
- Create: `src/app/(public)/pengajuan/baru/page.tsx` [P05], `src/app/(public)/pengajuan/berhasil/page.tsx` [P06], `src/app/(public)/lacak/page.tsx` [P07], `src/app/(public)/lacak/hasil/page.tsx` [P08], `src/app/(public)/pengajuan/[id]/page.tsx` [P09], `src/app/(public)/pengajuan/[id]/revisi/page.tsx` [P10], `src/app/(public)/pengajuan/[id]/ajukan-gedung/page.tsx` [P11], `src/app/(public)/pengajuan/[id]/alternatif/page.tsx` [P12], `src/app/(public)/pengajuan/[id]/pemulihan/page.tsx` [P13], `src/app/(public)/pengajuan/[id]/bukti/page.tsx` [P14]

**Interfaces:**
- Consumes: `api.public.*`, `api.guest.*`, `api.documents.*`, `useOverlay`, `StepTransition`.
- Produces: Complete guest-authenticated applicant lifecycle with automatic `#access=<token>` exchange and URL cleanup (`history.replaceState`).

- [ ] **Step 1: Implement applicant confirmation modals (`M03, M11, M12, M19, M21, M29`)**

Wire exact PRD copy and guards: `M03` and `M12` explicitly state *"Belum menjadi booking resmi"*; `M19` requires explicit impact acknowledgment checkbox; `M21` switches between direct cancel (pre-confirmed) and cancel request (post-confirmed, slot remains locked); `M29` confirms request remains active after declining an offer.

- [ ] **Step 2: Build `BookingWizard` (`P05`) & Receipt (`P06`)**

- 5-step wizard with parent-held state, `StepTransition` enter/exit animations, sticky right summary (desktop) / collapsible summary accordion (mobile), real `IndexedDB` PDF uploads with per-file progress/retry/`M01` preview/`M25` replace, dynamic room document requirements, flexibility toggles (time window & room candidates), pending overlap `M02` warning, `M23` dirty navigation guard + `beforeunload`, idempotent submit via `M03`.
- `P06` reads session-only receipt (redirects `/lacak` if absent), displays reference number + mask/unmask & copy for one-time private access code + private link, clear *"Pengajuan diterima — belum booking"* label, and CTA to `/pengajuan/[id]`.

- [ ] **Step 3: Build Tracking (`P07–P08`) & Private Portal (`P09–P14`)**

- `P07` & `P08`: exact normalized `Nama Pemohon + Nama Event` lookup (no URL query params, no autocomplete), single-match minimal status + CTA opening `M05`, multi-match hides list and prompts `M05`, generic not-found + `429` handling.
- `P09`: verifies guest session (auto-exchanging `#access=<token>` if present and cleaning URL, or prompting `M05` without flashing private data); renders separate Surat & Booking badges, conflict/cancellation flags, priority *"Langkah berikutnya"* card, immutable timeline, public admin notes, and contextual CTAs (`P10–P14`, `M21`, `M06`).
- `P10` (Revisi): locked non-requested fields, prefilled editable fields, `dipertahankan / perlu diganti / perlu review` tags, diff preview, `M11`, `M20` stale handling.
- `P11` (Ajukan ke Gedung): guarded strictly to public `APPROVED` + `NOT_SUBMITTED` + `ACTIVE` (redirects/blocks faculty), reuses data & ACC proof, optional building docs, live slot check, `M12`.
- `P12` (Alternatif) & `P13` (Pemulihan): open/expired/declined offer cards + allowed self-service candidates; `P13` side-by-side Before/After comparison (`design.md` §14.2), `KEEP`/`REVIEW`/`REPLACE` document impact list, cross-unit reroute disclosure, required upload via `M25`, `M19` apply with `M20` stale protection.
- `P14` (Bukti & Dokumen): 4 tabs (Dokumen Pengajuan, Surat ACC, Ringkasan Booking, Versi Sebelumnya), `M01` authorized preview/download, historical watermark when revised/cancelled, honest *"Belum tersedia"* when unissued.

- [ ] **Step 4: Verify TypeScript & lint**

Run: `npx tsc --noEmit && npm run lint`
Expected: PASS with 0 errors.

---

### Task 6: Dashboard Ditmawa (`D01–D06`) & Shared Admin Review Workspaces (`M08–M10, M16, M38`)

**Files:**
- Create: `src/components/overlays/modals/` (`ApproveLetterModal.tsx` [M08], `RequestRevisionModal.tsx` [M09], `RejectApplicationModal.tsx` [M10], `CalendarEventDetailModal.tsx` [M16], `ReissueGuestAccessModal.tsx` [M38])
- Create: `src/components/applications/AdminInboxTable.tsx`, `src/components/applications/AdminApplicationDetail.tsx`, `src/components/applications/HistoryTableWorkspace.tsx`
- Create: `src/app/admin/(protected)/ditmawa/page.tsx` [D01], `src/app/admin/(protected)/ditmawa/pengajuan/page.tsx` [D02], `src/app/admin/(protected)/ditmawa/pengajuan/[id]/page.tsx` [D03], `src/app/admin/(protected)/ditmawa/kalender/page.tsx` [D04], `src/app/admin/(protected)/ditmawa/fasilitas/page.tsx` [D05], `src/app/admin/(protected)/ditmawa/riwayat/page.tsx` [D06]

**Interfaces:**
- Consumes: `api.admin.*`, `CalendarWorkspace`, `useAdminSession`, `useOverlay`.
- Produces:
  - `AdminInboxTable({ roleMode: 'ditmawa' | 'logas' | 'faculty', scopeBuildingId?, scopeFacultyId? })` — URL-synced filter tabs, server-side pagination, mobile cards, zero bulk actions, preserves filters on Back from detail.
  - `AdminApplicationDetail({ roleMode: 'ditmawa' | 'logas' | 'faculty', applicationId })` — 4-tab detail (Ringkasan, Dokumen, Kalender & Konflik, Riwayat), checklist, sticky decision bar rendered strictly from `allowed_actions`, `M20` on 409 stale conflict (**Review Focus #1**).
  - `HistoryTableWorkspace({ roleMode: 'ditmawa' | 'logas' | 'faculty' })` — reusable across `D06`, `L12`, `F12`.

- [ ] **Step 1: Implement review & calendar detail modals (`M08, M09, M10, M16, M38`)**

- `M08`: checklist + optional public/internal notes + optional/required ACC attachment, primary button *"Setujui Surat"* (explicit copy: belum booking).
- `M09`: selectable field/document categories, required public instruction (5–1000 chars), optional internal note, approval-impact preview.
- `M10`: destructive danger styling, required public reason, terminal warning; preserves historic ACC if LOGAS rejects booking.
- `M16`: role-aware event detail — read-only for Ditmawa; opens edit (`M15`/`M24`) or delete (`M17`) for authorized LOGAS/Faculty blocks/external schedules; links to request detail for authorized bookings; never allows editing confirmed bookings directly.
- `M38`: stage-authorized guest token reissue with offline-verification category & checkbox, revokes old token/session, shows new code once.

- [ ] **Step 2: Build shared `AdminInboxTable`, `AdminApplicationDetail`, and `HistoryTableWorkspace`**

Ensure `AdminApplicationDetail` renders separated Surat & Booking badges, blocks Ditmawa ACC if `conflict_state === 'SLOT_UNAVAILABLE'` (guiding to revision `M09`), handles `409 STALE_VERSION` via `M20` reload without overwriting, and uses `M28` redacted modal when viewing cross-unit historical records.

- [ ] **Step 3: Implement Ditmawa routes (`D01–D06`)**

- `D01`: KPI cards (Menunggu Review, Perlu Revisi, Surat ACC Belum Submit Gedung, Konflik Terdeteksi) linking to filtered `D02`, oldest-first actionable table, today's public calendar summary (`D04`), recent decisions (`D06`). Zero ACC-duration analytics.
- `D02`, `D03`, `D04` (read-only `CalendarWorkspace`), `D05` (read-only public facility directory + `M28`), `D06` (`HistoryTableWorkspace`).

- [ ] **Step 4: Verify TypeScript & lint**

Run: `npx tsc --noEmit && npm run lint`
Expected: PASS with 0 errors.

---

### Task 7: Shared Master/Calendar Workspaces & Dashboard LOGAS/ASUS (`L01–L09, L12`, `M13, M15, M22, M24`)

**Files:**
- Create: `src/components/overlays/modals/` (`ConfirmBookingModal.tsx` [M13], `ScheduleBlockModal.tsx` [M15], `CancellationDecisionModal.tsx` [M22], `ExternalScheduleModal.tsx` [M24], `MasterFormDrawer.tsx` [Dual-mode slide-over drawer wrapper for `L06/L08/L09` & `F06/F08/F09`])
- Create: `src/components/facilities/` (`BuildingListWorkspace.tsx`, `BuildingFormView.tsx`, `RoomListWorkspace.tsx`, `RoomFormView.tsx`, `RoomRulesEditor.tsx`)
- Create: `src/app/admin/(protected)/logas/page.tsx` [L01], `src/app/admin/(protected)/logas/pengajuan/page.tsx` [L02], `src/app/admin/(protected)/logas/pengajuan/[id]/page.tsx` [L03], `src/app/admin/(protected)/logas/kalender/page.tsx` [L04], `src/app/admin/(protected)/logas/gedung/page.tsx` [L05], `src/app/admin/(protected)/logas/gedung/baru/page.tsx` [L06-new], `src/app/admin/(protected)/logas/gedung/[id]/page.tsx` [L06-detail], `src/app/admin/(protected)/logas/ruangan/page.tsx` [L07], `src/app/admin/(protected)/logas/ruangan/baru/page.tsx` [L08-new], `src/app/admin/(protected)/logas/ruangan/[id]/page.tsx` [L08-detail], `src/app/admin/(protected)/logas/ruangan/[id]/aturan/page.tsx` [L09], `src/app/admin/(protected)/logas/riwayat/page.tsx` [L12]

**Interfaces:**
- Consumes: `api.admin.*`, `AdminInboxTable`, `AdminApplicationDetail`, `CalendarWorkspace`, `HistoryTableWorkspace`, `useOverlay`.
- Produces:
  - `BuildingListWorkspace({ roleMode: 'logas' | 'faculty' })` & `BuildingFormView({ roleMode, buildingId?, inDrawer?, onSuccess? })`
  - `RoomListWorkspace({ roleMode: 'logas' | 'faculty' })` & `RoomFormView({ roleMode, roomId?, initialBuildingId?, inDrawer?, onSuccess? })`
  - `RoomRulesEditor({ roleMode: 'logas' | 'faculty', roomId, inDrawer?, onSuccess? })`

- [ ] **Step 1: Implement operational modals (`M13, M15, M22, M24`) & `MasterFormDrawer`**

- `M13`: operational + active ACC checklist, non-blocking pending warning, atomic confirmation refreshing detail, inbox, calendar, and conflicts.
- `M15` & `M24`: room/interval WIB, type/reference/source confirmation, pending-impact warning, fixed-overlap rejection preserving form input.
- `M22`: supports approve/deny applicant cancellation request AND operator-initiated operational cancellation with mandatory public reason.
- `MasterFormDrawer`: 720px right slide-over drawer hosting `BuildingFormView`, `RoomFormView`, or `RoomRulesEditor` with `M23` dirty check and *"Buka halaman penuh"* link.

- [ ] **Step 2: Build dual-mode `Building*`, `Room*`, and `RoomRulesEditor` workspaces**

- Create/edit buildings & rooms validate unique codes, readonly owner/route, real `IndexedDB` photo uploads (`M25`), catalog preview (`M28`), dependency-checked deactivation (`M17`), and critical change diff confirmation (`M31`).
- `RoomRulesEditor` manages per-day WIB opening hours, closed days, lead time, max duration, buffer, applicant categories, required/optional documents (stage-2 docs shown ONLY for `logas`, hidden for `faculty`), global policy inheritance preview, and confirmed-booking impact protection (`M31`).

- [ ] **Step 3: Implement LOGAS routes (`L01–L09, L12`)**

- `L01`: building-scoped KPIs, stage-2 actionable table, today's schedule, **anonymous pre-stage-2 demand aggregate panel** (zero applicant/event PII — **Review Focus #2**), and onboarding CTA to create building if unassigned with `manage_public_buildings`.
- `L02`: prominent building selector, stage-2 inbox only (excludes `NOT_SUBMITTED`), cancellation badge, preserves filters.
- `L03`: `AdminApplicationDetail` in `'logas'` mode with `M13`, `M09`, `M10`, `M22`, `M38`, and link to conflict workspace.
- `L04`: `CalendarWorkspace` in `'logas'` mode with `M15` & `M24` CTAs and `M16` event modal.
- `L05–L09` & `L12`: wire dual-mode master lists/forms/rules & history (respecting `manage_public_buildings` permission gating).

- [ ] **Step 4: Verify TypeScript & lint**

Run: `npx tsc --noEmit && npm run lint`
Expected: PASS with 0 errors.

---

### Task 8: Dashboard Kemahasiswaan Fakultas (`F01–F09, F12`, `M14`)

**Files:**
- Create: `src/components/overlays/modals/ApproveFacultyAtomicModal.tsx` [M14]
- Create: `src/app/admin/(protected)/fakultas/page.tsx` [F01], `src/app/admin/(protected)/fakultas/pengajuan/page.tsx` [F02], `src/app/admin/(protected)/fakultas/pengajuan/[id]/page.tsx` [F03], `src/app/admin/(protected)/fakultas/kalender/page.tsx` [F04], `src/app/admin/(protected)/fakultas/gedung/page.tsx` [F05], `src/app/admin/(protected)/fakultas/gedung/baru/page.tsx` [F06-new], `src/app/admin/(protected)/fakultas/gedung/[id]/page.tsx` [F06-detail], `src/app/admin/(protected)/fakultas/ruangan/page.tsx` [F07], `src/app/admin/(protected)/fakultas/ruangan/baru/page.tsx` [F08-new], `src/app/admin/(protected)/fakultas/ruangan/[id]/page.tsx` [F08-detail], `src/app/admin/(protected)/fakultas/ruangan/[id]/aturan/page.tsx` [F09], `src/app/admin/(protected)/fakultas/riwayat/page.tsx` [F12]

**Interfaces:**
- Consumes: `AdminInboxTable`, `AdminApplicationDetail`, `CalendarWorkspace`, `Building*`, `Room*`, `RoomRulesEditor`, `HistoryTableWorkspace`, `api.admin.*`.
- Produces: Complete 1-stage atomic Faculty dashboard isolated strictly by assigned `faculty_ids`.

- [ ] **Step 1: Implement `ApproveFacultyAtomicModal` (`M14`)**

Displays both `letter_status` and `booking_status` transitioning together in one transaction, checklist, pending-overlap warning, primary CTA *"Setujui Surat & Konfirmasi Booking"*, atomic `409` rollback handling via `M20` (never shows partial ACC).

- [ ] **Step 2: Implement Fakultas routes (`F01–F09, F12`)**

Wire all 10 routes reusing the shared workspaces in `'faculty'` mode:
- `F01` shows faculty-specific KPIs (no *"ACC belum submit gedung"* card) and multi-faculty scope selector when assigned >1 faculty.
- `F02` shows all faculty requests from initial submit.
- `F03` exposes `M14`, `M09`, `M10`, `M22`, `M38` (no submit-building CTA).
- `F04`–`F09` and `F12` operate exclusively within assigned faculty scope, omitting stage-2 document fields in `F09`.

- [ ] **Step 3: Verify TypeScript & lint**

Run: `npx tsc --noEmit && npm run lint`
Expected: PASS with 0 errors.

---

### Task 9: Conflict Detection, Optimizer Workspace & Offer System (`L10–L11`, `F10–F11`, `M18, M32, M33`)

**Files:**
- Create: `src/components/overlays/modals/` (`SendOfferModal.tsx` [M18], `RunOptimizerModal.tsx` [M32], `ManualAlternativeModal.tsx` [M33])
- Create: `src/components/conflicts/ConflictGroupList.tsx`, `src/components/conflicts/OptimizerWorkspace.tsx`
- Create: `src/app/admin/(protected)/logas/konflik/page.tsx` [L10], `src/app/admin/(protected)/logas/konflik/[id]/page.tsx` [L11], `src/app/admin/(protected)/fakultas/konflik/page.tsx` [F10], `src/app/admin/(protected)/fakultas/konflik/[id]/page.tsx` [F11]

**Interfaces:**
- Consumes: `api.admin.listConflicts`, `api.admin.getConflict`, `api.admin.runOptimization`, `api.admin.getOptimizationJob`, `api.admin.validateManualAlternative`, `api.admin.createOffer`, `useOverlay`.
- Produces: Complete conflict resolution & deterministic optimization workspace for both LOGAS and Faculty scopes.

- [ ] **Step 1: Implement `RunOptimizerModal` (`M32`), `ManualAlternativeModal` (`M33`), and `SendOfferModal` (`M18`)**

- `M32`: shows scope, selected actionable requests, fixed obstacles, candidate rooms, time limit, active official priority policy, and clear *"Tidak otomatis menyetujui atau memesan"* notice.
- `M33`: picks single request, target room in scope, and WIB interval; validates hard constraints via engine; if feasible seamlessly calls `replaceOverlay('M18', draftOffer)` (no stacking); if invalid shows inline constraint failure without override.
- `M18`: per-request offer preview (one or more feasible options), expiry WIB timestamp (default +24h), public message, approval-impact note, explicit confirmation when replacing an existing open offer.

- [ ] **Step 2: Build `ConflictGroupList` & `OptimizerWorkspace` (per `design.md` §14.1)**

- `ConflictGroupList`: filter by room, date, `conflict_state`, offer status, actionable-only; marks read-only groups when LOGAS has only pre-stage-2 anonymous demand.
- `OptimizerWorkspace`: 3 factual metric cards (*Permintaan bersaing*, *Dapat ditindak*, *Slot terkunci*), 7/5 desktop split (overlap timeline + actionable request selector where LOGAS anonymous pre-stage-2 demand is strictly non-selectable), async job progress panel with real elapsed timer and unmount cleanup (differentiating `SUCCEEDED`, `NO_SOLUTION`, `FAILED`, `STALE` and `OPTIMAL`/`FEASIBLE`/`INFEASIBLE`/`UNKNOWN`), allocation results table + explicit `unallocated` constraint reasons (zero fake AI scores, zero auto-book/approve-all), per-request *Kirim Penawaran* (`M18`), manual alternative (`M33`), offer history, and `M20` stale rerun guard.

- [ ] **Step 3: Wire `L10–L11` and `F10–F11` routes & verify TypeScript/lint**

Run: `npx tsc --noEmit && npm run lint`
Expected: PASS with 0 errors.

---

### Task 10: Dashboard Super Admin (`S01–S07`, `M26, M34–M37`), Hygiene Gate, `impeccable` Audit & Full Verification

**Files:**
- Create: `src/components/overlays/modals/` (`AccountFormModal.tsx` [M26], `UnitFormModal.tsx` [M34], `AssignmentModal.tsx` [M35], `MasterDataModal.tsx` [M36], `AuditDetailModal.tsx` [M37])
- Create: `src/components/super/` (`SuperOverview.tsx`, `AccountsManager.tsx`, `UnitsManager.tsx`, `AssignmentsManager.tsx`, `GlobalConfigManager.tsx`, `AuditLogViewer.tsx`, `GlobalDirectoryView.tsx`)
- Create: `src/app/admin/(protected)/super/page.tsx` [S01], `src/app/admin/(protected)/super/akun/page.tsx` [S02], `src/app/admin/(protected)/super/unit/page.tsx` [S03], `src/app/admin/(protected)/super/assignment/page.tsx` [S04], `src/app/admin/(protected)/super/konfigurasi/page.tsx` [S05], `src/app/admin/(protected)/super/audit/page.tsx` [S06], `src/app/admin/(protected)/super/fasilitas/page.tsx` [S07]
- Test: `tests/hygiene-and-routes.test.ts`

**Interfaces:**
- Consumes: `api.super.*`, `useOverlay`, `DataTable`, `M17`, `M28`, `M31`.
- Produces: Complete Super Admin configuration/governance dashboard + automated route/hygiene test gate.

- [ ] **Step 1: Implement Super Admin modals (`M26, M34, M35, M36, M37`)**

- `M26`: create/edit/re-activate officer account; never displays plaintext password; on create/reset displays secure once-only activation link copy panel (`/admin/aktivasi#token=...`); validates unique email, valid scope, and last-admin protection.
- `M34`: unit/faculty create & edit with unique code and dependency validation.
- `M35`: assignment manager (readonly role, assigned buildings/faculties, `manage_public_buildings` toggle for LOGAS only, last-responsible-admin guard, impact preview).
- `M36`: category/amenity CRUD (deactivation via `M17` preserving historical references).
- `M37`: read-only redacted audit detail with correlation ID copy (zero tokens, passwords, or private applicant documents).

- [ ] **Step 2: Implement Super Admin pages (`S01–S07`)**

- `S01`: system KPIs (Unit Aktif, Akun Aktif, Gedung/Ruangan Aktif, Assignment Perlu Perhatian) + recent config audit panel; zero operational approval actions or private application docs.
- `S02` (Akun), `S03` (Unit & Fakultas), `S04` (3 tabs: Matriks Role read-only, Assignment Admin, Gedung Tanpa Pengelola), `S05` (Kategori/Amenity, Policy Global with `M31` diff/impact check, Konten Publik, and **strictly read-only** *Mode Demo* status panel — zero reset/fault buttons), `S06` (read-only Audit Log with filters & `M37`), `S07` (read-only Global Directory with orphan-building warning, `M28` preview, and link to `S04`).

- [ ] **Step 3: Write and run `tests/hygiene-and-routes.test.ts` (**Review Focus #4**)**

Create automated Vitest check verifying:
- Every one of the 60 PRD routes exists under `src/app/` (exact file existence check across all 60 specifications).
- Zero UI JSX/TSX string literals outside comments contain PRD markers (`\b(P0[1-9]|P1[0-6]|A0[1-4]|X0[1-3]|D0[1-6]|L0[1-9]|L1[0-2]|F0[1-9]|F1[0-2]|S0[1-7]|M0[1-9]|M[1-3][0-9]|B0[1-9]|B1[0-2])\b`).
- Zero UI JSX/TSX components contain demo quick-login, switch-role, or seed-reset buttons (`__alurRuangQA` referenced only in `src/lib/engine/test-hooks.ts` and root bootstrap registration).

- [ ] **Step 4: Run full static, unit, integration, build & live responsive `impeccable` verification**

Run:
1. `npx vitest run` (all unit, engine, and hygiene tests PASS)
2. `npx tsc --noEmit` (0 errors)
3. `npm run lint` (0 errors)
4. `npm run build` (production Next.js build succeeds cleanly)
5. Start production server (`npm run start`) and perform live visual & interactive audit across `360px`, `768px`, and `1440px` viewports (public flow, Ditmawa ACC, applicant building submit, LOGAS confirm & 5-event GSG optimizer, Faculty atomic confirm, Super Admin read-only Mode Demo, keyboard navigation, reduced-motion, zero horizontal overflow) applying `.agent/skills/impeccable/reference/audit.md` and `polish.md`.
