import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const PROJECT_ROOT = path.resolve(__dirname, '..');
const SRC_DIR = path.join(PROJECT_ROOT, 'src');

function walkFiles(dir: string, exts: string[]): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(fullPath, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      results.push(fullPath);
    }
  }
  return results;
}

/**
 * Strips single-line and multi-line JS/TS/JSX comments while preserving
 * single-quoted, double-quoted, and template string literals intact.
 */
function stripCommentsPreservingStrings(source: string): string {
  let out = '';
  let i = 0;
  const n = source.length;

  while (i < n) {
    const ch = source[i]!;
    const next = source[i + 1];

    // Single-line comment
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < n && source[i] !== '\n') i += 1;
      out += ' ';
      continue;
    }

    // Multi-line comment (also covers JSX {/* ... */})
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < n && !(source[i] === '*' && source[i + 1] === '/')) {
        if (source[i] === '\n') out += '\n';
        i += 1;
      }
      i += 2;
      out += ' ';
      continue;
    }

    // String literals
    if (ch === '"' || ch === "'" || ch === '`') {
      const quote = ch;
      out += ch;
      i += 1;
      while (i < n) {
        const c = source[i]!;
        out += c;
        if (c === '\\' && i + 1 < n) {
          out += source[i + 1]!;
          i += 2;
          continue;
        }
        if (c === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }

    out += ch;
    i += 1;
  }

  return out;
}

const ALL_60_PRD_ROUTE_FILES = [
  // Public routes (P01–P16)
  'src/app/(public)/page.tsx',
  'src/app/(public)/fasilitas/page.tsx',
  'src/app/(public)/fasilitas/[slug]/page.tsx',
  'src/app/(public)/kalender/page.tsx',
  'src/app/(public)/lacak/page.tsx',
  'src/app/(public)/lacak/hasil/page.tsx',
  'src/app/(public)/pengajuan/baru/page.tsx',
  'src/app/(public)/pengajuan/berhasil/page.tsx',
  'src/app/(public)/pengajuan/[id]/page.tsx',
  'src/app/(public)/pengajuan/[id]/revisi/page.tsx',
  'src/app/(public)/pengajuan/[id]/ajukan-gedung/page.tsx',
  'src/app/(public)/pengajuan/[id]/alternatif/page.tsx',
  'src/app/(public)/pengajuan/[id]/pemulihan/page.tsx',
  'src/app/(public)/pengajuan/[id]/bukti/page.tsx',
  'src/app/(public)/panduan/page.tsx',
  'src/app/(public)/privasi/page.tsx',

  // Auth & system routes (A01–A04, X01–X03)
  'src/app/admin/(auth)/login/page.tsx',
  'src/app/admin/(auth)/aktivasi/page.tsx',
  'src/app/admin/(protected)/profil/page.tsx',
  'src/app/admin/(protected)/page.tsx',
  'src/app/403/page.tsx',
  'src/app/not-found.tsx',
  'src/app/error.tsx',

  // Admin Ditmawa routes (D01–D06)
  'src/app/admin/(protected)/ditmawa/page.tsx',
  'src/app/admin/(protected)/ditmawa/pengajuan/page.tsx',
  'src/app/admin/(protected)/ditmawa/pengajuan/[id]/page.tsx',
  'src/app/admin/(protected)/ditmawa/kalender/page.tsx',
  'src/app/admin/(protected)/ditmawa/fasilitas/page.tsx',
  'src/app/admin/(protected)/ditmawa/riwayat/page.tsx',

  // Admin LOGAS/ASUS routes (L01–L12 including baru/[id] variants)
  'src/app/admin/(protected)/logas/page.tsx',
  'src/app/admin/(protected)/logas/pengajuan/page.tsx',
  'src/app/admin/(protected)/logas/pengajuan/[id]/page.tsx',
  'src/app/admin/(protected)/logas/kalender/page.tsx',
  'src/app/admin/(protected)/logas/gedung/page.tsx',
  'src/app/admin/(protected)/logas/gedung/baru/page.tsx',
  'src/app/admin/(protected)/logas/gedung/[id]/page.tsx',
  'src/app/admin/(protected)/logas/ruangan/page.tsx',
  'src/app/admin/(protected)/logas/ruangan/baru/page.tsx',
  'src/app/admin/(protected)/logas/ruangan/[id]/page.tsx',
  'src/app/admin/(protected)/logas/ruangan/[id]/aturan/page.tsx',
  'src/app/admin/(protected)/logas/konflik/page.tsx',
  'src/app/admin/(protected)/logas/konflik/[id]/page.tsx',
  'src/app/admin/(protected)/logas/riwayat/page.tsx',

  // Admin Fakultas routes (F01–F12 including baru/[id] variants)
  'src/app/admin/(protected)/fakultas/page.tsx',
  'src/app/admin/(protected)/fakultas/pengajuan/page.tsx',
  'src/app/admin/(protected)/fakultas/pengajuan/[id]/page.tsx',
  'src/app/admin/(protected)/fakultas/kalender/page.tsx',
  'src/app/admin/(protected)/fakultas/gedung/page.tsx',
  'src/app/admin/(protected)/fakultas/gedung/baru/page.tsx',
  'src/app/admin/(protected)/fakultas/gedung/[id]/page.tsx',
  'src/app/admin/(protected)/fakultas/ruangan/page.tsx',
  'src/app/admin/(protected)/fakultas/ruangan/baru/page.tsx',
  'src/app/admin/(protected)/fakultas/ruangan/[id]/page.tsx',
  'src/app/admin/(protected)/fakultas/ruangan/[id]/aturan/page.tsx',
  'src/app/admin/(protected)/fakultas/konflik/page.tsx',
  'src/app/admin/(protected)/fakultas/konflik/[id]/page.tsx',
  'src/app/admin/(protected)/fakultas/riwayat/page.tsx',

  // Super Admin routes (S01–S07)
  'src/app/admin/(protected)/super/page.tsx',
  'src/app/admin/(protected)/super/akun/page.tsx',
  'src/app/admin/(protected)/super/unit/page.tsx',
  'src/app/admin/(protected)/super/assignment/page.tsx',
  'src/app/admin/(protected)/super/konfigurasi/page.tsx',
  'src/app/admin/(protected)/super/audit/page.tsx',
  'src/app/admin/(protected)/super/fasilitas/page.tsx',
];

const PRD_MARKER_REGEX =
  /\b(P0[1-9]|P1[0-6]|A0[1-4]|X0[1-3]|D0[1-6]|L0[1-9]|L1[0-2]|F0[1-9]|F1[0-2]|S0[1-7]|M0[1-9]|M[1-3][0-9]|B0[1-9]|B1[0-2])\b/g;

const RAW_HEX_REGEX =
  /#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/g;

describe('Hygiene Gate & 60 PRD Route Existence', () => {
  it('has exact physical files on disk for all 60 PRD routes (and baru/[id] variants)', () => {
    const missing = ALL_60_PRD_ROUTE_FILES.filter(
      (relPath) => !fs.existsSync(path.join(PROJECT_ROOT, relPath)),
    );
    expect(missing).toEqual([]);
  });

  it('contains zero PRD markers in non-comment code/UI strings across src/', () => {
    const files = walkFiles(SRC_DIR, ['.ts', '.tsx']);
    const violations: Array<{ file: string; matches: string[] }> = [];

    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      const stripped = stripCommentsPreservingStrings(content);
      const matches = stripped.match(PRD_MARKER_REGEX);
      if (matches && matches.length > 0) {
        violations.push({
          file: path.relative(PROJECT_ROOT, file),
          matches: Array.from(new Set(matches)),
        });
      }
    }

    expect(violations).toEqual([]);
  });

  it('contains zero raw hex color literals in src/components/ and src/app/ TSX files', () => {
    const componentFiles = walkFiles(
      path.join(SRC_DIR, 'components'),
      ['.tsx'],
    );
    const appFiles = walkFiles(path.join(SRC_DIR, 'app'), ['.tsx']);
    const violations: Array<{ file: string; matches: string[] }> = [];

    for (const file of [...componentFiles, ...appFiles]) {
      const content = fs.readFileSync(file, 'utf8');
      const stripped = stripCommentsPreservingStrings(content);
      const matches = stripped.match(RAW_HEX_REGEX);
      if (matches && matches.length > 0) {
        violations.push({
          file: path.relative(PROJECT_ROOT, file),
          matches: Array.from(new Set(matches)),
        });
      }
    }

    expect(violations).toEqual([]);
  });

  it('keeps __alurRuangQA hooks strictly out of UI pages and components outside ClientBootstrap', () => {
    const files = walkFiles(SRC_DIR, ['.ts', '.tsx']);
    const allowedRelPaths = new Set([
      path.normalize('src/lib/engine/test-hooks.ts'),
      path.normalize('src/components/overlays/ClientBootstrap.tsx'),
    ]);
    const violations: string[] = [];

    for (const file of files) {
      const rel = path.normalize(path.relative(PROJECT_ROOT, file));
      if (allowedRelPaths.has(rel)) continue;
      const content = fs.readFileSync(file, 'utf8');
      if (content.includes('__alurRuangQA')) {
        violations.push(rel);
      }
    }

    expect(violations).toEqual([]);
  });
});
