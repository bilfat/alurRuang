// IndexedDB blob storage for uploaded documents/photos + synthetic seed PDFs + short-lived access tokens.
// PRD Ref: M01, P14, BR11, §15.1; Design Ref: §5.2

import type { ApplicationDocument } from '@/types/domain';
import { generateId } from '@/lib/api/client';

export const BLOB_DB_NAME = 'alurruang-files-v1';
const BLOB_STORE_NAME = 'files';

export interface StoredBlobRecord {
  id: string;
  blob: Blob;
  filename: string;
  mime_type: string;
  size_bytes: number;
  created_at: string;
}

interface DocumentAccessTokenRecord {
  token: string;
  document_id: string;
  blob_id: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  issued_to: string;
  expires_at_ms: number;
}

const memoryFallbackStore = new Map<string, StoredBlobRecord>();
const accessTokenStore = new Map<string, DocumentAccessTokenRecord>();

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openBlobDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(BLOB_DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(BLOB_STORE_NAME)) {
        db.createObjectStore(BLOB_STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Gagal membuka penyimpanan dokumen lokal.'));
  });
}

function escapePdfText(input: string): string {
  return input
    .replaceAll('\\', '\\\\')
    .replaceAll('(', '\\(')
    .replaceAll(')', '\\)')
    .replace(/[^\x20-\x7E]/g, ' ');
}

/**
 * Generates a syntactically valid minimal PDF 1.4 Blob for seeded simulation documents
 * so preview viewers and downloads always work out of the box.
 */
export function createSyntheticPdfBlob(title: string, lines: string[]): Blob {
  const safeTitle = escapePdfText(title);
  const contentLines = [
    'BT',
    '/F1 14 Tf',
    '50 760 Td',
    `(${safeTitle}) Tj`,
    '/F1 10 Tf',
    '0 -24 Td',
    '(Dokumen Simulasi AlurRuang - Bukan Dokumen Resmi Institusi) Tj',
  ];

  for (const line of lines.slice(0, 18)) {
    contentLines.push('0 -16 Td');
    contentLines.push(`(${escapePdfText(line)}) Tj`);
  }
  contentLines.push('ET');
  const stream = contentLines.join('\n');

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  let body = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(body.length);
    body += obj;
  }
  const xrefStart = body.length;
  body += `xref\n0 ${objects.length + 1}\n`;
  body += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i += 1) {
    const off = offsets[i] ?? 0;
    body += `${String(off).padStart(10, '0')} 00000 n \n`;
  }
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  return new Blob([body], { type: 'application/pdf' });
}

export async function putBlob(record: StoredBlobRecord): Promise<void> {
  memoryFallbackStore.set(record.id, record);
  if (!hasIndexedDb()) return;

  try {
    const db = await openBlobDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(BLOB_STORE_NAME, 'readwrite');
      tx.objectStore(BLOB_STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Gagal menyimpan dokumen.'));
    });
    db.close();
  } catch {
    // Keep memory fallback intact when storage quota or private mode restricts IndexedDB
  }
}

export async function getBlob(id: string): Promise<StoredBlobRecord | null> {
  if (hasIndexedDb()) {
    try {
      const db = await openBlobDb();
      const rec = await new Promise<StoredBlobRecord | null>((resolve, reject) => {
        const tx = db.transaction(BLOB_STORE_NAME, 'readonly');
        const req = tx.objectStore(BLOB_STORE_NAME).get(id);
        req.onsuccess = () =>
          resolve((req.result as StoredBlobRecord | undefined) ?? null);
        req.onerror = () => reject(req.error);
      });
      db.close();
      if (rec) return rec;
    } catch {
      // Fall back to memory map
    }
  }
  return memoryFallbackStore.get(id) ?? null;
}

export async function deleteBlob(id: string): Promise<void> {
  memoryFallbackStore.delete(id);
  if (!hasIndexedDb()) return;
  try {
    const db = await openBlobDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(BLOB_STORE_NAME, 'readwrite');
      tx.objectStore(BLOB_STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore cleanup errors
  }
}

export async function clearAllBlobs(): Promise<void> {
  memoryFallbackStore.clear();
  accessTokenStore.clear();
  if (!hasIndexedDb()) return;
  try {
    const db = await openBlobDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(BLOB_STORE_NAME, 'readwrite');
      tx.objectStore(BLOB_STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore cleanup errors
  }
}

export async function ensureSeedDocumentBlob(
  doc: ApplicationDocument,
  summaryLines: string[],
): Promise<StoredBlobRecord> {
  const existing = await getBlob(doc.id);
  if (existing) return existing;

  const blob = createSyntheticPdfBlob(doc.label, [
    `Berkas: ${doc.filename}`,
    `Jenis: ${doc.kind}`,
    `Versi: v${doc.version}`,
    ...summaryLines,
  ]);

  const record: StoredBlobRecord = {
    id: doc.id,
    blob,
    filename: doc.filename,
    mime_type: doc.mime_type,
    size_bytes: blob.size,
    created_at: doc.uploaded_at,
  };
  await putBlob(record);
  return record;
}

export async function warmSeedDocumentBlobs(
  applications: Array<{
    reference: string;
    event_name: string;
    room_name: string;
    building_name: string;
    owner_unit_name: string;
    documents?: ApplicationDocument[];
  }>,
): Promise<void> {
  const tasks: Array<Promise<StoredBlobRecord>> = [];
  for (const app of applications) {
    for (const doc of app.documents ?? []) {
      tasks.push(
        ensureSeedDocumentBlob(doc, [
          `Nomor Referensi: ${app.reference}`,
          `Kegiatan: ${app.event_name}`,
          `Fasilitas: ${app.room_name} (${app.building_name})`,
          `Unit Pengelola: ${app.owner_unit_name}`,
        ]),
      );
    }
  }
  await Promise.allSettled(tasks);
}

export interface DocumentAccessGrant {
  access_token: string;
  document_id: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  expires_at: string;
  blob_url: string;
}

export async function issueDocumentAccessGrant(params: {
  document: ApplicationDocument;
  actorId: string;
  fallbackLines?: string[];
  ttlMs?: number;
}): Promise<DocumentAccessGrant> {
  const ttlMs = params.ttlMs ?? 5 * 60 * 1000;
  let stored = await getBlob(params.document.id);
  if (!stored) {
    stored = await ensureSeedDocumentBlob(
      params.document,
      params.fallbackLines ?? [`Referensi Pengajuan: ${params.document.application_id}`],
    );
  }

  const token = generateId('docacc');
  const expiresAtMs = Date.now() + ttlMs;
  accessTokenStore.set(token, {
    token,
    document_id: params.document.id,
    blob_id: stored.id,
    filename: stored.filename,
    mime_type: stored.mime_type,
    size_bytes: stored.size_bytes,
    issued_to: params.actorId,
    expires_at_ms: expiresAtMs,
  });

  const blobUrl =
    typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
      ? URL.createObjectURL(stored.blob)
      : `blob:alurruang/${stored.id}?token=${token}`;

  return {
    access_token: token,
    document_id: params.document.id,
    filename: stored.filename,
    mime_type: stored.mime_type,
    size_bytes: stored.size_bytes,
    expires_at: new Date(expiresAtMs).toISOString(),
    blob_url: blobUrl,
  };
}

export async function resolveDocumentAccessToken(
  token: string,
): Promise<StoredBlobRecord | null> {
  const grant = accessTokenStore.get(token);
  if (!grant) return null;
  if (Date.now() > grant.expires_at_ms) {
    accessTokenStore.delete(token);
    return null;
  }
  return getBlob(grant.blob_id);
}
