'use client';

// Form input primitives: TextInput, Textarea, Select, Checkbox, Switch, NumberInput, SearchInput, FormErrorSummary.
// Design Ref: §8.1, §10, §15.4

import * as React from 'react';
import * as RadixCheckbox from '@radix-ui/react-checkbox';
import * as RadixSwitch from '@radix-ui/react-switch';
import {
  AlertCircle,
  Check,
  ChevronDown,
  Minus,
  Search,
  X,
} from 'lucide-react';

interface FieldWrapperProps {
  id: string;
  label: string;
  required?: boolean;
  readOnly?: boolean;
  helperText?: string;
  error?: string;
  counter?: string;
  className?: string;
  children: React.ReactNode;
}

function FieldWrapper({
  id,
  label,
  required,
  readOnly,
  helperText,
  error,
  counter,
  className = '',
  children,
}: FieldWrapperProps) {
  return (
    <div className={['flex min-w-0 flex-col gap-1.5', className].filter(Boolean).join(' ')}>
      <div className="flex items-baseline justify-between gap-2">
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
        <div className="flex items-center gap-2">
          {readOnly ? (
            <span className="text-[12px] font-medium text-[var(--text-secondary)]">
              Hanya baca
            </span>
          ) : null}
          {counter ? (
            <span className="tabular text-[12px] text-[var(--text-secondary)]">
              {counter}
            </span>
          ) : null}
        </div>
      </div>
      {children}
      {error ? (
        <p
          id={`${id}-error`}
          role="alert"
          className="flex items-start gap-1.5 text-[13px] leading-[20px] text-[var(--danger-fg)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : helperText ? (
        <p
          id={`${id}-helper`}
          className="text-[13px] leading-[20px] text-[var(--text-secondary)]"
        >
          {helperText}
        </p>
      ) : null}
    </div>
  );
}

export interface TextInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'id'> {
  id?: string;
  label: string;
  helperText?: string;
  error?: string;
  containerClassName?: string;
}

export const TextInput = React.forwardRef<HTMLInputElement, TextInputProps>(
  function TextInput(
    {
      id: providedId,
      label,
      helperText,
      error,
      required,
      readOnly,
      containerClassName,
      className = '',
      ...rest
    },
    ref,
  ) {
    const autoId = React.useId();
    const id = providedId ?? autoId;
    const describedBy = error
      ? `${id}-error`
      : helperText
        ? `${id}-helper`
        : undefined;

    return (
      <FieldWrapper
        id={id}
        label={label}
        required={required}
        readOnly={readOnly}
        helperText={helperText}
        error={error}
        className={containerClassName}
      >
        <input
          ref={ref}
          id={id}
          required={required}
          readOnly={readOnly}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={describedBy}
          className={['field text-[16px] md:text-[14px]', className]
            .filter(Boolean)
            .join(' ')}
          {...rest}
        />
      </FieldWrapper>
    );
  },
);

export interface TextareaProps
  extends Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'id'> {
  id?: string;
  label: string;
  helperText?: string;
  error?: string;
  showCount?: boolean;
  containerClassName?: string;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  function Textarea(
    {
      id: providedId,
      label,
      helperText,
      error,
      required,
      readOnly,
      showCount = false,
      maxLength,
      value,
      defaultValue,
      containerClassName,
      className = '',
      ...rest
    },
    ref,
  ) {
    const autoId = React.useId();
    const id = providedId ?? autoId;
    const describedBy = error
      ? `${id}-error`
      : helperText
        ? `${id}-helper`
        : undefined;
    const currentLen =
      typeof value === 'string'
        ? value.length
        : typeof defaultValue === 'string'
          ? defaultValue.length
          : 0;
    const counter =
      showCount && typeof maxLength === 'number'
        ? `${currentLen}/${maxLength}`
        : showCount
          ? `${currentLen}`
          : undefined;

    return (
      <FieldWrapper
        id={id}
        label={label}
        required={required}
        readOnly={readOnly}
        helperText={helperText}
        error={error}
        counter={counter}
        className={containerClassName}
      >
        <textarea
          ref={ref}
          id={id}
          required={required}
          readOnly={readOnly}
          maxLength={maxLength}
          value={value}
          defaultValue={defaultValue}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={describedBy}
          className={[
            'field min-h-[112px] resize-y text-[16px] md:text-[14px]',
            className,
          ]
            .filter(Boolean)
            .join(' ')}
          {...rest}
        />
      </FieldWrapper>
    );
  },
);

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SearchableSelectOption extends SelectOption {
  description?: string;
  keywords?: string;
}

export interface SearchableSelectProps {
  id?: string;
  label: string;
  options: SearchableSelectOption[];
  value: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  helperText?: string;
  error?: string;
  required?: boolean;
  disabled?: boolean;
  containerClassName?: string;
  className?: string;
}

export function SearchableSelect({
  id: providedId,
  label,
  options,
  value,
  onValueChange,
  placeholder = 'Pilih salah satu…',
  searchPlaceholder = 'Ketik untuk mencari…',
  emptyMessage = 'Tidak ada pilihan yang cocok.',
  helperText,
  error,
  required,
  disabled,
  containerClassName,
  className = '',
}: SearchableSelectProps) {
  const autoId = React.useId();
  const id = providedId ?? autoId;
  const listboxId = `${id}-listbox`;
  const searchInputId = `${id}-search`;
  const describedBy = error
    ? `${id}-error`
    : helperText
      ? `${id}-helper`
      : undefined;

  const containerRef = React.useRef<HTMLDivElement>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const searchRef = React.useRef<HTMLInputElement>(null);

  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [highlightedIndex, setHighlightedIndex] = React.useState(0);

  const selectedOption = React.useMemo(
    () => options.find((o) => o.value === value) ?? null,
    [options, value],
  );

  const filteredOptions = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => {
      const hay = [o.label, o.description ?? '', o.keywords ?? '']
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [options, query]);

  React.useEffect(() => {
    setHighlightedIndex(0);
  }, [query, open]);

  React.useEffect(() => {
    if (!open) return;
    const focusTimer = window.setTimeout(() => {
      searchRef.current?.focus();
    }, 0);

    const onPointerDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [open]);

  const selectOption = (opt: SearchableSelectOption) => {
    if (opt.disabled) return;
    onValueChange(opt.value);
    setOpen(false);
    setQuery('');
    triggerRef.current?.focus();
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (!open) {
      if (
        event.key === 'ArrowDown' ||
        event.key === 'Enter' ||
        event.key === ' '
      ) {
        event.preventDefault();
        if (!disabled) setOpen(true);
      }
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
      setQuery('');
      triggerRef.current?.focus();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      setHighlightedIndex((i) =>
        filteredOptions.length === 0 ? 0 : (i + 1) % filteredOptions.length,
      );
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlightedIndex((i) =>
        filteredOptions.length === 0
          ? 0
          : (i - 1 + filteredOptions.length) % filteredOptions.length,
      );
    } else if (event.key === 'Enter') {
      const target = filteredOptions[highlightedIndex];
      if (target && !target.disabled) {
        event.preventDefault();
        selectOption(target);
      }
    }
  };

  return (
    <FieldWrapper
      id={id}
      label={label}
      required={required}
      helperText={helperText}
      error={error}
      className={containerClassName}
    >
      <div
        ref={containerRef}
        className="relative"
        onKeyDown={handleKeyDown}
      >
        <button
          ref={triggerRef}
          id={id}
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-haspopup="listbox"
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={describedBy}
          disabled={disabled}
          onClick={() => {
            if (disabled) return;
            setOpen((prev) => !prev);
            if (open) setQuery('');
          }}
          className={[
            'field flex w-full cursor-pointer items-center justify-between gap-2 text-left text-[16px] md:text-[14px]',
            !selectedOption ? 'text-[var(--text-secondary)]' : '',
            className,
          ]
            .filter(Boolean)
            .join(' ')}
        >
          <span className="min-w-0 flex-1 truncate">
            {selectedOption ? selectedOption.label : placeholder}
          </span>
          <ChevronDown
            className={[
              'h-4 w-4 shrink-0 text-[var(--text-secondary)] transition-transform',
              open ? 'rotate-180' : '',
            ].join(' ')}
            aria-hidden="true"
          />
        </button>

        {open ? (
          <div className="absolute right-0 left-0 z-[var(--z-dropdown)] mt-1.5 overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface)] shadow-[var(--shadow-2)]">
            <div className="border-b border-[var(--border-subtle)] bg-[var(--slate-50)] p-2">
              <div className="relative flex items-center">
                <Search
                  className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[var(--text-secondary)]"
                  aria-hidden="true"
                />
                <input
                  ref={searchRef}
                  id={searchInputId}
                  type="text"
                  role="searchbox"
                  aria-label={`Cari ${label}`}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={searchPlaceholder}
                  autoComplete="off"
                  spellCheck={false}
                  className="h-9 w-full rounded-[var(--radius-md)] border border-[var(--border-control)] bg-[var(--surface)] pr-8 pl-8 text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--primary)] focus:outline-none"
                />
                {query ? (
                  <button
                    type="button"
                    aria-label="Hapus pencarian dropdown"
                    onClick={() => {
                      setQuery('');
                      searchRef.current?.focus();
                    }}
                    className="absolute right-1.5 inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--slate-100)] hover:text-[var(--text-primary)]"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            </div>

            <ul
              id={listboxId}
              role="listbox"
              aria-label={label}
              className="m-0 max-h-[260px] list-none overflow-y-auto p-1.5"
            >
              {filteredOptions.length === 0 ? (
                <li className="px-3 py-4 text-center text-[13px] text-[var(--text-secondary)]">
                  {emptyMessage}
                </li>
              ) : (
                filteredOptions.map((option, idx) => {
                  const isSelected = option.value === value;
                  const isHighlighted = idx === highlightedIndex;
                  return (
                    <li
                      key={option.value}
                      role="option"
                      aria-selected={isSelected}
                      aria-disabled={option.disabled || undefined}
                      onMouseEnter={() => setHighlightedIndex(idx)}
                      onClick={() => selectOption(option)}
                      className={[
                        'flex min-h-[40px] cursor-pointer items-start justify-between gap-2 rounded-[var(--radius-md)] px-2.5 py-2 text-left transition-colors',
                        option.disabled
                          ? 'cursor-not-allowed opacity-50'
                          : isSelected
                            ? 'bg-[var(--brand-50)] text-[var(--brand-900)]'
                            : isHighlighted
                              ? 'bg-[var(--slate-100)] text-[var(--text-primary)]'
                              : 'text-[var(--text-primary)]',
                      ].join(' ')}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13px] leading-[18px] font-medium">
                          {option.label}
                        </span>
                        {option.description ? (
                          <span className="block text-[12px] leading-[17px] text-[var(--text-secondary)]">
                            {option.description}
                          </span>
                        ) : null}
                      </span>
                      {isSelected ? (
                        <Check
                          className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]"
                          aria-hidden="true"
                        />
                      ) : null}
                    </li>
                  );
                })
              )}
            </ul>
          </div>
        ) : null}
      </div>
    </FieldWrapper>
  );
}

export interface SelectProps
  extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'id'> {
  id?: string;
  label: string;
  options: SelectOption[];
  placeholder?: string;
  helperText?: string;
  error?: string;
  containerClassName?: string;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  function Select(
    {
      id: providedId,
      label,
      options,
      placeholder,
      helperText,
      error,
      required,
      containerClassName,
      className = '',
      ...rest
    },
    ref,
  ) {
    const autoId = React.useId();
    const id = providedId ?? autoId;
    const describedBy = error
      ? `${id}-error`
      : helperText
        ? `${id}-helper`
        : undefined;

    return (
      <FieldWrapper
        id={id}
        label={label}
        required={required}
        helperText={helperText}
        error={error}
        className={containerClassName}
      >
        <div className="relative">
          <select
            ref={ref}
            id={id}
            required={required}
            aria-invalid={Boolean(error) || undefined}
            aria-describedby={describedBy}
            className={[
              'field appearance-none pr-10 text-[16px] md:text-[14px]',
              className,
            ]
              .filter(Boolean)
              .join(' ')}
            {...rest}
          >
            {placeholder ? (
              <option value="" disabled={required}>
                {placeholder}
              </option>
            ) : null}
            {options.map((option) => (
              <option
                key={option.value}
                value={option.value}
                disabled={option.disabled}
              >
                {option.label}
              </option>
            ))}
          </select>
          <ChevronDown
            className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)]"
            aria-hidden="true"
          />
        </div>
      </FieldWrapper>
    );
  },
);

export interface CheckboxProps {
  id?: string;
  label: React.ReactNode;
  description?: string;
  checked?: boolean | 'indeterminate';
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean | 'indeterminate') => void;
  disabled?: boolean;
  required?: boolean;
  error?: string;
  name?: string;
  value?: string;
  className?: string;
}

export function Checkbox({
  id: providedId,
  label,
  description,
  checked,
  defaultChecked,
  onCheckedChange,
  disabled,
  required,
  error,
  name,
  value,
  className = '',
}: CheckboxProps) {
  const autoId = React.useId();
  const id = providedId ?? autoId;
  const describedBy = error
    ? `${id}-error`
    : description
      ? `${id}-desc`
      : undefined;

  return (
    <div className={['flex flex-col gap-1', className].filter(Boolean).join(' ')}>
      <div className="flex min-h-[44px] items-start gap-3 py-2">
        <RadixCheckbox.Root
          id={id}
          checked={checked}
          defaultChecked={defaultChecked}
          onCheckedChange={onCheckedChange}
          disabled={disabled}
          required={required}
          name={name}
          value={value}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={describedBy}
          className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] border border-[var(--border-control)] bg-[var(--surface)] text-[var(--white)] transition-colors data-[state=checked]:border-[var(--primary)] data-[state=checked]:bg-[var(--primary)] data-[state=indeterminate]:border-[var(--primary)] data-[state=indeterminate]:bg-[var(--primary)] disabled:cursor-not-allowed disabled:bg-[var(--disabled-bg)]"
        >
          <RadixCheckbox.Indicator className="flex items-center justify-center">
            {checked === 'indeterminate' ? (
              <Minus className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </RadixCheckbox.Indicator>
        </RadixCheckbox.Root>
        <div className="min-w-0 flex-1">
          <label
            htmlFor={id}
            className="block cursor-pointer text-[14px] leading-[20px] font-medium text-[var(--text-primary)]"
          >
            {label}
          </label>
          {description ? (
            <p
              id={`${id}-desc`}
              className="mt-0.5 text-[13px] leading-[20px] text-[var(--text-secondary)]"
            >
              {description}
            </p>
          ) : null}
        </div>
      </div>
      {error ? (
        <p
          id={`${id}-error`}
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

export interface SwitchProps {
  id?: string;
  label: string;
  description?: string;
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  disabled?: boolean;
  name?: string;
  className?: string;
}

export function Switch({
  id: providedId,
  label,
  description,
  checked,
  defaultChecked,
  onCheckedChange,
  disabled,
  name,
  className = '',
}: SwitchProps) {
  const autoId = React.useId();
  const id = providedId ?? autoId;

  return (
    <div
      className={[
        'flex min-h-[44px] items-center justify-between gap-4 py-1.5',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="min-w-0 flex-1">
        <label
          htmlFor={id}
          className="block cursor-pointer text-[14px] leading-[20px] font-semibold text-[var(--text-primary)]"
        >
          {label}
        </label>
        {description ? (
          <p
            id={`${id}-desc`}
            className="mt-0.5 text-[13px] leading-[20px] text-[var(--text-secondary)]"
          >
            {description}
          </p>
        ) : null}
      </div>
      <RadixSwitch.Root
        id={id}
        checked={checked}
        defaultChecked={defaultChecked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
        name={name}
        aria-describedby={description ? `${id}-desc` : undefined}
        className="relative inline-flex h-6 w-10 shrink-0 cursor-pointer items-center rounded-full border border-[var(--border-control)] bg-[var(--slate-200)] transition-colors data-[state=checked]:border-[var(--primary)] data-[state=checked]:bg-[var(--primary)] disabled:cursor-not-allowed disabled:bg-[var(--disabled-bg)]"
      >
        <RadixSwitch.Thumb className="pointer-events-none block h-[18px] w-[18px] translate-x-0.5 rounded-full bg-[var(--white)] shadow-sm transition-transform data-[state=checked]:translate-x-[18px]" />
      </RadixSwitch.Root>
    </div>
  );
}

export interface NumberInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'id'> {
  id?: string;
  label: string;
  unit?: string;
  helperText?: string;
  error?: string;
  containerClassName?: string;
}

export const NumberInput = React.forwardRef<HTMLInputElement, NumberInputProps>(
  function NumberInput(
    {
      id: providedId,
      label,
      unit,
      helperText,
      error,
      required,
      readOnly,
      containerClassName,
      className = '',
      ...rest
    },
    ref,
  ) {
    const autoId = React.useId();
    const id = providedId ?? autoId;
    const describedBy = error
      ? `${id}-error`
      : helperText
        ? `${id}-helper`
        : undefined;

    return (
      <FieldWrapper
        id={id}
        label={label}
        required={required}
        readOnly={readOnly}
        helperText={helperText}
        error={error}
        className={containerClassName}
      >
        <div className="relative flex items-center">
          <input
            ref={ref}
            id={id}
            type="number"
            inputMode="numeric"
            required={required}
            readOnly={readOnly}
            aria-invalid={Boolean(error) || undefined}
            aria-describedby={describedBy}
            className={[
              'field tabular text-[16px] md:text-[14px]',
              unit ? 'pr-16' : '',
              className,
            ]
              .filter(Boolean)
              .join(' ')}
            {...rest}
          />
          {unit ? (
            <span
              className="pointer-events-none absolute right-3 text-[13px] font-medium text-[var(--text-secondary)]"
              aria-hidden="true"
            >
              {unit}
            </span>
          ) : null}
        </div>
      </FieldWrapper>
    );
  },
);

export interface SearchInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'onChange'> {
  value: string;
  onValueChange: (nextValue: string) => void;
  label?: string;
  clearLabel?: string;
  debounceMs?: number;
  onDebouncedChange?: (value: string) => void;
  containerClassName?: string;
}

export function SearchInput({
  id: providedId,
  value,
  onValueChange,
  label,
  clearLabel = 'Hapus pencarian',
  debounceMs = 0,
  onDebouncedChange,
  placeholder = 'Cari…',
  containerClassName = '',
  className = '',
  ...rest
}: SearchInputProps) {
  const autoId = React.useId();
  const id = providedId ?? autoId;
  const onDebouncedRef = React.useRef(onDebouncedChange);
  const lastEmittedRef = React.useRef(value);

  React.useEffect(() => {
    onDebouncedRef.current = onDebouncedChange;
  }, [onDebouncedChange]);

  React.useEffect(() => {
    if (debounceMs <= 0) return;
    if (value === lastEmittedRef.current) return;
    const timer = window.setTimeout(() => {
      lastEmittedRef.current = value;
      onDebouncedRef.current?.(value);
    }, debounceMs);
    return () => window.clearTimeout(timer);
  }, [value, debounceMs]);

  return (
    <div className={['flex min-w-0 flex-col gap-1.5', containerClassName].filter(Boolean).join(' ')}>
      {label ? (
        <label
          htmlFor={id}
          className="text-[14px] leading-[20px] font-semibold text-[var(--text-primary)]"
        >
          {label}
        </label>
      ) : null}
      <div className="relative flex items-center">
        <Search
          className="pointer-events-none absolute left-3 h-[18px] w-[18px] text-[var(--text-secondary)]"
          aria-hidden="true"
        />
        <input
          id={id}
          type="search"
          value={value}
          placeholder={placeholder}
          onChange={(e) => onValueChange(e.target.value)}
          className={[
            'field pl-10 text-[16px] md:text-[14px]',
            value ? 'pr-11' : '',
            className,
          ]
            .filter(Boolean)
            .join(' ')}
          {...rest}
        />
        {value ? (
          <button
            type="button"
            aria-label={clearLabel}
            onClick={() => {
              lastEmittedRef.current = '';
              onValueChange('');
              onDebouncedRef.current?.('');
            }}
            className="absolute right-0 flex h-[44px] w-[44px] items-center justify-center rounded-[var(--radius-md)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </div>
  );
}

export interface FormErrorSummaryProps {
  title?: string;
  errors: Array<{ fieldId?: string; message: string }>;
  className?: string;
}

export function FormErrorSummary({
  title = 'Periksa kembali data yang perlu diperbaiki',
  errors,
  className = '',
}: FormErrorSummaryProps) {
  if (errors.length === 0) return null;

  return (
    <div
      role="alert"
      tabIndex={-1}
      className={[
        'rounded-[var(--radius-md)] border border-[var(--danger-border)] bg-[var(--danger-bg)] p-4 text-[var(--danger-fg)]',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-[14px] leading-[20px] font-semibold">{title}</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px] leading-[20px]">
            {errors.map((item, idx) => (
              <li key={`${item.fieldId ?? 'err'}-${idx}`}>
                {item.fieldId ? (
                  <a
                    href={`#${item.fieldId}`}
                    className="underline hover:no-underline"
                  >
                    {item.message}
                  </a>
                ) : (
                  item.message
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
