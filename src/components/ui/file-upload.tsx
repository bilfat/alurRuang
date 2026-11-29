'use client';

// Accessible file upload dropzone + per-file status list.
// Design Ref: §8.1, §10

import * as React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  Loader2,
  RefreshCw,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { Button } from './button';

export type UploadItemStatus = 'queued' | 'uploading' | 'success' | 'error';

export interface UploadedFileItem {
  id: string;
  filename: string;
  sizeBytes: number;
  mimeType?: string;
  version?: number;
  status: UploadItemStatus;
  progress?: number;
  errorMessage?: string;
}

export interface FileUploadProps {
  id?: string;
  label: string;
  description?: string;
  accept?: string;
  maxSizeLabel?: string;
  multiple?: boolean;
  required?: boolean;
  disabled?: boolean;
  files: UploadedFileItem[];
  onFilesSelected: (files: File[]) => void;
  onRetryFile?: (fileId: string) => void;
  onRemoveFile?: (fileId: string) => void;
  error?: string;
  className?: string;
}

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function FileUpload({
  id: providedId,
  label,
  description,
  accept = 'application/pdf,.pdf',
  maxSizeLabel,
  multiple = false,
  required = false,
  disabled = false,
  files,
  onFilesSelected,
  onRetryFile,
  onRemoveFile,
  error,
  className = '',
}: FileUploadProps) {
  const autoId = React.useId();
  const id = providedId ?? autoId;
  const errorId = `${id}-error`;
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = React.useState(false);

  const handleFileList = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || disabled) return;
    const picked = Array.from(fileList);
    onFilesSelected(multiple ? picked : picked.slice(0, 1));
    if (inputRef.current) {
      inputRef.current.value = '';
    }
  };

  return (
    <div className={['flex min-w-0 flex-col gap-2', className].filter(Boolean).join(' ')}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <label
          htmlFor={id}
          className="text-[14px] leading-[20px] font-semibold text-[var(--text-primary)]"
        >
          {label}
          {required ? (
            <span className="ml-1 text-[var(--danger-fg)]" aria-hidden="true">
              *
            </span>
          ) : null}
        </label>
        {maxSizeLabel ? (
          <span className="text-[12px] text-[var(--text-secondary)]">
            {maxSizeLabel}
          </span>
        ) : null}
      </div>

      {description ? (
        <p className="text-[13px] leading-[20px] text-[var(--text-secondary)]">
          {description}
        </p>
      ) : null}

      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          handleFileList(e.dataTransfer.files);
        }}
        className={[
          'flex min-h-[144px] flex-col items-center justify-center gap-3 rounded-[var(--radius-lg)] border border-dashed p-5 text-center transition-colors',
          isDragging
            ? 'border-[var(--primary)] bg-[var(--surface-selected)]'
            : error
              ? 'border-[var(--danger-border)] bg-[var(--danger-bg)]'
              : 'border-[var(--border-control)] bg-[var(--surface)]',
          disabled ? 'cursor-not-allowed bg-[var(--surface-hover)] opacity-80' : '',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <UploadCloud
          className="h-6 w-6 text-[var(--primary)]"
          aria-hidden="true"
        />
        <div className="space-y-1">
          <p className="text-[14px] font-medium text-[var(--text-primary)]">
            Tarik dan letakkan berkas di sini, atau pilih dari perangkat
          </p>
          <p className="text-[13px] text-[var(--text-secondary)]">
            {maxSizeLabel ?? 'Periksa format dan ukuran berkas sesuai ketentuan.'}
          </p>
        </div>
        <input
          ref={inputRef}
          id={id}
          type="file"
          accept={accept}
          multiple={multiple}
          disabled={disabled}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={error ? errorId : undefined}
          onChange={(e) => handleFileList(e.target.files)}
          className="sr-only"
        />
        <Button
          variant="secondary"
          size="md"
          disabled={disabled}
          onClick={() => inputRef.current?.click()}
        >
          Pilih File
        </Button>
      </div>

      {files.length > 0 ? (
        <ul className="space-y-2" aria-label="Daftar berkas terunggah">
          {files.map((item) => (
            <li
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface)] p-3"
            >
              <div className="flex min-w-0 flex-1 items-start gap-2.5">
                <FileText
                  className="mt-0.5 h-5 w-5 shrink-0 text-[var(--text-secondary)]"
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <p className="break-words text-[14px] font-medium text-[var(--text-primary)]">
                    {item.filename}
                  </p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-[var(--text-secondary)]">
                    <span className="tabular">{formatFileSize(item.sizeBytes)}</span>
                    {item.version ? (
                      <span className="tabular">Versi {item.version}</span>
                    ) : null}
                    {item.status === 'uploading' ? (
                      <span className="inline-flex items-center gap-1 text-[var(--info-fg)]">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        Mengunggah
                        {typeof item.progress === 'number' ? ` ${item.progress}%` : '…'}
                      </span>
                    ) : null}
                    {item.status === 'success' ? (
                      <span className="inline-flex items-center gap-1 text-[var(--success-fg)]">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Siap digunakan
                      </span>
                    ) : null}
                    {item.status === 'error' ? (
                      <span className="inline-flex items-center gap-1 text-[var(--danger-fg)]">
                        <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        {item.errorMessage ?? 'Unggahan gagal'}
                      </span>
                    ) : null}
                  </div>
                  {item.status === 'uploading' &&
                  typeof item.progress === 'number' ? (
                    <div
                      role="progressbar"
                      aria-valuenow={item.progress}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`Progres unggah ${item.filename}`}
                      className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--slate-200)]"
                    >
                      <div
                        className="h-full bg-[var(--primary)] transition-[width] duration-100"
                        style={{ width: `${Math.min(100, Math.max(0, item.progress))}%` }}
                      />
                    </div>
                  ) : null}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {item.status === 'error' && onRetryFile ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    leadingIcon={<RefreshCw className="h-3.5 w-3.5" />}
                    onClick={() => onRetryFile(item.id)}
                  >
                    Coba lagi
                  </Button>
                ) : null}
                {onRemoveFile && item.status !== 'uploading' ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    leadingIcon={<Trash2 className="h-3.5 w-3.5" />}
                    aria-label={`Hapus berkas ${item.filename}`}
                    onClick={() => onRemoveFile(item.id)}
                  >
                    Hapus
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      {error ? (
        <p
          id={errorId}
          role="alert"
          className="flex items-start gap-1.5 text-[13px] leading-[20px] text-[var(--danger-fg)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
}
