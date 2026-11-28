'use client';

// Action button and accessible icon-only button primitives.
// Design Ref: §2.3, §8.1, §15.4

import * as React from 'react';
import { Loader2 } from 'lucide-react';

export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'ghost'
  | 'danger'
  | 'link';

export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  pending?: boolean;
  pendingLabel?: string;
  leadingIcon?: React.ReactNode;
  trailingIcon?: React.ReactNode;
  fullWidth?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'btn-primary',
  secondary: 'btn-secondary',
  ghost: 'btn-ghost',
  danger: 'btn-danger',
  link: 'btn-link',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-[44px] md:min-h-[36px] px-3 py-1.5 text-[13px] leading-[18px]',
  md: 'min-h-[44px] px-4 py-2.5 text-[14px] leading-[20px]',
  lg: 'min-h-[48px] px-5 py-3 text-[14px] leading-[20px]',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(
    {
      variant = 'primary',
      size = 'md',
      pending = false,
      pendingLabel,
      leadingIcon,
      trailingIcon,
      fullWidth = false,
      disabled,
      type = 'button',
      className = '',
      onClick,
      children,
      ...rest
    },
    ref,
  ) {
    const isBlocked = Boolean(disabled || pending);

    const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
      if (isBlocked) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      onClick?.(event);
    };

    return (
      <button
        ref={ref}
        type={type}
        disabled={isBlocked}
        aria-disabled={isBlocked || undefined}
        aria-busy={pending || undefined}
        onClick={handleClick}
        className={[
          'btn',
          VARIANT_CLASSES[variant],
          SIZE_CLASSES[size],
          fullWidth ? 'w-full' : '',
          className,
        ]
          .filter(Boolean)
          .join(' ')}
        {...rest}
      >
        {pending ? (
          <>
            <Loader2
              className="h-4 w-4 shrink-0 animate-spin"
              aria-hidden="true"
            />
            <span>{pendingLabel ?? 'Memproses…'}</span>
          </>
        ) : (
          <>
            {leadingIcon ? (
              <span className="inline-flex shrink-0 items-center" aria-hidden="true">
                {leadingIcon}
              </span>
            ) : null}
            <span>{children}</span>
            {trailingIcon ? (
              <span className="inline-flex shrink-0 items-center" aria-hidden="true">
                {trailingIcon}
              </span>
            ) : null}
          </>
        )}
      </button>
    );
  },
);

export interface IconButtonProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  label: string;
  icon: React.ReactNode;
  variant?: 'secondary' | 'ghost' | 'danger';
  pending?: boolean;
}

export const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(
  function IconButton(
    {
      label,
      icon,
      variant = 'ghost',
      pending = false,
      disabled,
      type = 'button',
      className = '',
      onClick,
      ...rest
    },
    ref,
  ) {
    const isBlocked = Boolean(disabled || pending);

    const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
      if (isBlocked) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      onClick?.(event);
    };

    return (
      <button
        ref={ref}
        type={type}
        aria-label={label}
        title={label}
        disabled={isBlocked}
        aria-disabled={isBlocked || undefined}
        aria-busy={pending || undefined}
        onClick={handleClick}
        className={[
          'btn min-h-[44px] min-w-[44px] p-0',
          VARIANT_CLASSES[variant],
          className,
        ]
          .filter(Boolean)
          .join(' ')}
        {...rest}
      >
        {pending ? (
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
        ) : (
          <span className="inline-flex items-center justify-center" aria-hidden="true">
            {icon}
          </span>
        )}
      </button>
    );
  },
);
