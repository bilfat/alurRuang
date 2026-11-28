'use client';

// Explicit Asia/Jakarta (WIB) date and time picker primitive.
// Design Ref: §8.1, §10, §16.3

import * as React from 'react';
import { AlertCircle, Calendar, Clock } from 'lucide-react';

export interface DateTimePickerProps {
  id?: string;
  label: string;
  dateValue: string; // YYYY-MM-DD in WIB
  startTimeValue: string; // HH:mm in WIB
  endTimeValue?: string; // HH:mm in WIB (optional for single-timestamp mode)
  onDateChange: (date: string) => void;
  onStartTimeChange: (time: string) => void;
  onEndTimeChange?: (time: string) => void;
  minDate?: string;
  maxDate?: string;
  timeOptions?: string[];
  required?: boolean;
  disabled?: boolean;
  helperText?: string;
  error?: string;
  className?: string;
}

const DEFAULT_TIME_SLOTS: string[] = Array.from({ length: 33 }, (_, i) => {
  const totalMinutes = 6 * 60 + i * 30; // 06:00 to 22:00
  const hh = String(Math.floor(totalMinutes / 60)).padStart(2, '0');
  const mm = String(totalMinutes % 60).padStart(2, '0');
  return `${hh}:${mm}`;
});

export function DateTimePicker({
  id: providedId,
  label,
  dateValue,
  startTimeValue,
  endTimeValue,
  onDateChange,
  onStartTimeChange,
  onEndTimeChange,
  minDate,
  maxDate,
  timeOptions = DEFAULT_TIME_SLOTS,
  required = false,
  disabled = false,
  helperText,
  error,
  className = '',
}: DateTimePickerProps) {
  const autoId = React.useId();
  const id = providedId ?? autoId;
  const hasEndTime = typeof onEndTimeChange === 'function';
  const describedBy = error
    ? `${id}-error`
    : helperText
      ? `${id}-helper`
      : undefined;

  return (
    <fieldset className={['min-w-0 border-0 p-0', className].filter(Boolean).join(' ')}>
      <legend className="float-left mb-1.5 w-full p-0 text-[14px] leading-[20px] font-semibold text-[var(--text-primary)]">
        <span className="flex flex-wrap items-baseline justify-between gap-2">
          <span>
            {label}
            {required ? (
              <span className="ml-1 text-[var(--danger-fg)]" aria-hidden="true">
                *
              </span>
            ) : null}
          </span>
          <span className="text-[12px] font-medium text-[var(--text-secondary)]">
            Zona waktu: WIB (Asia/Jakarta)
          </span>
        </span>
      </legend>

      <div
        className={[
          'clear-both grid grid-cols-1 gap-3',
          hasEndTime ? 'sm:grid-cols-3' : 'sm:grid-cols-2',
        ].join(' ')}
      >
        <div className="flex min-w-0 flex-col gap-1">
          <label
            htmlFor={`${id}-date`}
            className="flex items-center gap-1.5 text-[13px] font-medium text-[var(--text-secondary)]"
          >
            <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Tanggal</span>
          </label>
          <input
            id={`${id}-date`}
            type="date"
            value={dateValue}
            min={minDate}
            max={maxDate}
            required={required}
            disabled={disabled}
            aria-invalid={Boolean(error) || undefined}
            aria-describedby={describedBy}
            onChange={(e) => onDateChange(e.target.value)}
            className="field tabular text-[16px] md:text-[14px]"
          />
        </div>

        <div className="flex min-w-0 flex-col gap-1">
          <label
            htmlFor={`${id}-start`}
            className="flex items-center gap-1.5 text-[13px] font-medium text-[var(--text-secondary)]"
          >
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{hasEndTime ? 'Jam mulai (WIB)' : 'Jam (WIB)'}</span>
          </label>
          <select
            id={`${id}-start`}
            value={startTimeValue}
            required={required}
            disabled={disabled}
            aria-invalid={Boolean(error) || undefined}
            aria-describedby={describedBy}
            onChange={(e) => onStartTimeChange(e.target.value)}
            className="field tabular text-[16px] md:text-[14px]"
          >
            <option value="">Pilih jam</option>
            {timeOptions.map((slot) => (
              <option key={slot} value={slot}>
                {slot.replace(':', '.')} WIB
              </option>
            ))}
          </select>
        </div>

        {hasEndTime ? (
          <div className="flex min-w-0 flex-col gap-1">
            <label
              htmlFor={`${id}-end`}
              className="flex items-center gap-1.5 text-[13px] font-medium text-[var(--text-secondary)]"
            >
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Jam selesai (WIB)</span>
            </label>
            <select
              id={`${id}-end`}
              value={endTimeValue ?? ''}
              required={required}
              disabled={disabled}
              aria-invalid={Boolean(error) || undefined}
              aria-describedby={describedBy}
              onChange={(e) => onEndTimeChange(e.target.value)}
              className="field tabular text-[16px] md:text-[14px]"
            >
              <option value="">Pilih jam</option>
              {timeOptions.map((slot) => (
                <option
                  key={slot}
                  value={slot}
                  disabled={Boolean(startTimeValue && slot <= startTimeValue)}
                >
                  {slot.replace(':', '.')} WIB
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </div>

      {error ? (
        <p
          id={`${id}-error`}
          role="alert"
          className="mt-1.5 flex items-start gap-1.5 text-[13px] leading-[20px] text-[var(--danger-fg)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : helperText ? (
        <p
          id={`${id}-helper`}
          className="mt-1.5 text-[13px] leading-[20px] text-[var(--text-secondary)]"
        >
          {helperText}
        </p>
      ) : null}
    </fieldset>
  );
}
