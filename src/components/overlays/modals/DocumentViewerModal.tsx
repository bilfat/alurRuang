'use client';

// PRD Ref: M01; Design Ref: §8.2, §10, §13, §13.1
// Authorized document & public facility photo preview modal with ObjectURL cleanup.

import * as React from 'react';
import {
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { api, isApiError, type DocumentAccessGrant } from '@/lib/api';
import { formatBytes } from '@/lib/ui/date-time';
import {
  AlertBanner,
  Button,
  ErrorState,
  IconButton,
  Skeleton,
} from '@/components/ui';
import {
  OverlayBody,
  OverlayFooter,
  OverlayHeader,
} from '../OverlayHost';
import type {
  DocumentViewerModalProps,
  OverlayInjectedProps,
} from '../registry';

const MIN_ZOOM = 50;
const MAX_ZOOM = 200;
const ZOOM_STEP = 25;

export function DocumentViewerModal(
  props: DocumentViewerModalProps & OverlayInjectedProps,
) {
  const { close, pending } = props;
  const [zoom, setZoom] = React.useState(100);
  const [loading, setLoading] = React.useState(
    props.mode === 'private-document',
  );
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [grant, setGrant] = React.useState<DocumentAccessGrant | null>(null);
  const [reloadNonce, setReloadNonce] = React.useState(0);
  const activeBlobUrlRef = React.useRef<string | null>(null);

  const isPrivate = props.mode === 'private-document';
  const isLocalDraft = props.mode === 'local-draft';
  const documentId = isPrivate ? props.documentId : null;
  const draftBlob = isLocalDraft ? props.blob : null;
  const draftFilename = isLocalDraft ? props.filename : null;
  const draftMime = isLocalDraft ? props.mimeType : null;
  const draftSize = isLocalDraft ? props.sizeBytes : null;

  const revokeActiveBlob = React.useCallback(() => {
    if (
      activeBlobUrlRef.current &&
      activeBlobUrlRef.current.startsWith('blob:') &&
      typeof URL !== 'undefined' &&
      typeof URL.revokeObjectURL === 'function'
    ) {
      URL.revokeObjectURL(activeBlobUrlRef.current);
      activeBlobUrlRef.current = null;
    }
  }, []);

  React.useEffect(() => {
    if (!isLocalDraft || !draftBlob || !draftFilename || !draftMime) {
      return;
    }
    revokeActiveBlob();
    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      const url = URL.createObjectURL(draftBlob);
      activeBlobUrlRef.current = url;
      setGrant({
        access_token: 'local-draft',
        document_id: 'local-draft',
        filename: draftFilename,
        mime_type: draftMime,
        size_bytes: draftSize ?? draftBlob.size,
        blob_url: url,
        expires_at: new Date(Date.now() + 5 * 60_000).toISOString(),
      });
    }
    setLoading(false);
    return () => {
      revokeActiveBlob();
    };
  }, [isLocalDraft, draftBlob, draftFilename, draftMime, draftSize, revokeActiveBlob]);

  React.useEffect(() => {
    if (!isPrivate || !documentId) {
      return;
    }

    let cancelled = false;
    setLoading(true);
    setErrorMessage(null);
    setGrant(null);
    revokeActiveBlob();

    api.documents
      .requestAccess(documentId)
      .then((res) => {
        if (cancelled) {
          if (
            res.blob_url.startsWith('blob:') &&
            typeof URL !== 'undefined' &&
            typeof URL.revokeObjectURL === 'function'
          ) {
            URL.revokeObjectURL(res.blob_url);
          }
          return;
        }
        activeBlobUrlRef.current = res.blob_url;
        setGrant(res);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (isApiError(err)) {
          setErrorMessage(err.message);
        } else {
          setErrorMessage(
            'Dokumen tidak dapat dimuat saat ini. Coba muat ulang atau unduh langsung.',
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
      revokeActiveBlob();
    };
  }, [isPrivate, documentId, reloadNonce, revokeActiveBlob]);

  const headerTitle =
    props.mode === 'public-photo'
      ? props.title
      : props.mode === 'local-draft'
        ? props.title
        : props.title || grant?.filename || props.filename || 'Pratinjau Dokumen';

  const headerSubtitle =
    props.mode === 'public-photo'
      ? props.subtitle
      : props.mode === 'local-draft'
        ? `${props.filename} · ${formatBytes(props.sizeBytes)} · Draf lokal`
        : [
            props.documentType,
            typeof props.version === 'number' ? `Versi ${props.version}` : null,
            grant ? formatBytes(grant.size_bytes) : null,
          ]
            .filter(Boolean)
            .join(' · ') || undefined;

  const isImageGrant = Boolean(grant && grant.mime_type.startsWith('image/'));
  const isPdfGrant = Boolean(grant && grant.mime_type === 'application/pdf');

  return (
    <>
      <OverlayHeader
        title={headerTitle}
        description={headerSubtitle}
        icon={
          props.mode === 'public-photo' || isImageGrant ? (
            <ImageIcon className="h-5 w-5 text-[var(--primary)]" />
          ) : (
            <FileText className="h-5 w-5 text-[var(--primary)]" />
          )
        }
        onClose={close}
        closeDisabled={pending}
        trailing={
          <div className="hidden items-center gap-1 sm:flex">
            <IconButton
              label="Perkecil tampilan"
              icon={<ZoomOut className="h-4 w-4" />}
              disabled={zoom <= MIN_ZOOM || loading}
              onClick={() => setZoom((z) => Math.max(MIN_ZOOM, z - ZOOM_STEP))}
            />
            <span className="tabular min-w-[46px] text-center text-[13px] font-semibold text-[var(--text-secondary)]">
              {zoom}%
            </span>
            <IconButton
              label="Perbesar tampilan"
              icon={<ZoomIn className="h-4 w-4" />}
              disabled={zoom >= MAX_ZOOM || loading}
              onClick={() => setZoom((z) => Math.min(MAX_ZOOM, z + ZOOM_STEP))}
            />
            <IconButton
              label="Reset pembesaran"
              icon={<RotateCcw className="h-4 w-4" />}
              disabled={zoom === 100 || loading}
              onClick={() => setZoom(100)}
            />
          </div>
        }
      />

      <OverlayBody className="flex flex-col gap-4 bg-[var(--slate-50)]">
        {/* Mobile zoom bar */}
        <div className="flex items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-1.5 sm:hidden">
          <span className="text-[13px] font-medium text-[var(--text-secondary)]">
            Pembesaran
          </span>
          <div className="flex items-center gap-1">
            <IconButton
              label="Perkecil tampilan"
              icon={<ZoomOut className="h-4 w-4" />}
              disabled={zoom <= MIN_ZOOM || loading}
              onClick={() => setZoom((z) => Math.max(MIN_ZOOM, z - ZOOM_STEP))}
            />
            <span className="tabular min-w-[44px] text-center text-[13px] font-semibold text-[var(--text-primary)]">
              {zoom}%
            </span>
            <IconButton
              label="Perbesar tampilan"
              icon={<ZoomIn className="h-4 w-4" />}
              disabled={zoom >= MAX_ZOOM || loading}
              onClick={() => setZoom((z) => Math.min(MAX_ZOOM, z + ZOOM_STEP))}
            />
          </div>
        </div>

        {props.mode === 'public-photo' ? (
          <div className="flex min-h-[320px] flex-1 items-center justify-center overflow-auto rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface)] p-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={props.src}
              alt={props.alt}
              style={{ width: `${zoom}%`, maxWidth: zoom > 100 ? 'none' : '100%' }}
              className="h-auto max-h-[64dvh] rounded-[var(--radius-md)] object-contain transition-[width] duration-150"
            />
          </div>
        ) : loading ? (
          <div
            aria-busy="true"
            aria-label="Memuat dokumen terotorisasi"
            className="flex min-h-[360px] flex-1 flex-col gap-3 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface)] p-6"
          >
            <Skeleton className="h-6 w-1/3" />
            <Skeleton className="h-[280px] w-full" />
          </div>
        ) : errorMessage ? (
          <ErrorState
            title="Pratinjau tidak tersedia"
            description={errorMessage}
            onRetry={() => setReloadNonce((n) => n + 1)}
          />
        ) : grant ? (
          <>
            <div className="flex min-h-[360px] flex-1 items-center justify-center overflow-auto rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface)] p-3">
              {isImageGrant ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={grant.blob_url}
                  alt={grant.filename}
                  style={{
                    width: `${zoom}%`,
                    maxWidth: zoom > 100 ? 'none' : '100%',
                  }}
                  className="h-auto max-h-[62dvh] rounded-[var(--radius-sm)] object-contain"
                />
              ) : isPdfGrant ? (
                <iframe
                  src={grant.blob_url}
                  title={`Pratinjau ${grant.filename}`}
                  style={{
                    width: `${zoom}%`,
                    minWidth: '100%',
                  }}
                  className="h-[58dvh] min-h-[340px] rounded-[var(--radius-sm)] border-0 bg-[var(--surface)]"
                />
              ) : (
                <div className="max-w-[42ch] space-y-2 py-8 text-center">
                  <FileText
                    className="mx-auto h-10 w-10 text-[var(--text-secondary)]"
                    aria-hidden="true"
                  />
                  <p className="text-[14px] font-semibold text-[var(--text-primary)]">
                    Format berkas tidak dapat ditampilkan langsung
                  </p>
                  <p className="text-[13px] text-[var(--text-secondary)]">
                    Gunakan tombol Unduh Berkas di bawah untuk membuka salinan
                    terotorisasi secara aman.
                  </p>
                </div>
              )}
            </div>
            {isPdfGrant ? (
              <AlertBanner
                tone="info"
                title="Akses pratinjau bersifat sementara"
                description="Jika pratinjau PDF tidak tampil pada peramban Anda, gunakan tombol Unduh Berkas atau Buka di Tab Baru di bawah."
              />
            ) : null}
          </>
        ) : null}
      </OverlayBody>

      <OverlayFooter>
        {grant ? (
          <div className="flex flex-wrap items-center gap-2 sm:mr-auto">
            <a
              href={grant.blob_url}
              download={grant.filename}
              className="btn btn-secondary min-h-[44px] px-4 py-2.5 text-[14px]"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Unduh Berkas</span>
            </a>
            <a
              href={grant.blob_url}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-ghost min-h-[44px] px-4 py-2.5 text-[14px]"
            >
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              <span>Buka di Tab Baru</span>
            </a>
          </div>
        ) : null}
        <Button variant="primary" onClick={close}>
          Tutup
        </Button>
      </OverlayFooter>
    </>
  );
}
