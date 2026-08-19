import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/utils/cn';

/**
 * Button variants map to intent, not to colour:
 *
 *  - `primary`   the single most useful action on a screen;
 *  - `secondary` a real alternative, visually calmer;
 *  - `quiet`     an action that should not compete for attention;
 *  - `growth`    replication and things that spread the good further;
 *  - `danger`    destructive or consent-withdrawing actions.
 */
export type ButtonVariant = 'primary' | 'secondary' | 'quiet' | 'growth' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-accent text-on-accent hover:bg-accent-hover shadow-[0_1px_2px_rgb(0_0_0/0.06)] active:translate-y-px',
  secondary:
    'bg-surface-raised text-text-strong border border-border-strong hover:bg-surface-sunken active:translate-y-px',
  quiet: 'text-text-muted hover:text-text-strong hover:bg-surface-sunken',
  growth: 'bg-growth-subtle text-growth-text border border-transparent hover:border-growth',
  danger: 'bg-danger-subtle text-danger-text border border-transparent hover:border-danger',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  // 44px minimum touch target on the two sizes used on mobile.
  sm: 'min-h-9 gap-1.5 rounded-control px-3 text-sm',
  md: 'min-h-11 gap-2 rounded-control px-4 text-sm',
  lg: 'min-h-12 gap-2 rounded-control px-5 text-base',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Renders full width. Used by the mobile sheet actions. */
  block?: boolean;
  iconLeading?: ReactNode;
  iconTrailing?: ReactNode;
}

/**
 * The button's appearance, without the button.
 *
 * An action that navigates must be an `<a>` — a link inside a `<button>` is
 * invalid markup and loses middle-click, "open in new tab" and the browser's
 * own affordances. This lets those links look identical without any component
 * duplicating the class lists.
 */
export function buttonClassName({
  variant = 'secondary',
  size = 'md',
  block = false,
  className,
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  block?: boolean;
  className?: string;
} = {}): string {
  return cn(
    'inline-flex items-center justify-center font-medium',
    'transition-[background-color,border-color,color,transform] duration-150 ease-gentle',
    'disabled:pointer-events-none disabled:opacity-50',
    VARIANT_CLASSES[variant],
    SIZE_CLASSES[size],
    block && 'w-full',
    className,
  );
}

export function Button({
  variant = 'secondary',
  size = 'md',
  block = false,
  iconLeading,
  iconTrailing,
  className,
  type = 'button',
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonClassName({ variant, size, block, className })}
      {...props}
    >
      {iconLeading}
      {children}
      {iconTrailing}
    </button>
  );
}

/** Icon-only button. `label` is required — it becomes the accessible name. */
export interface IconButtonProps extends Omit<ButtonProps, 'children' | 'block'> {
  label: string;
  icon: ReactNode;
}

export function IconButton({ label, icon, size = 'md', className, ...props }: IconButtonProps) {
  return (
    <Button
      aria-label={label}
      title={label}
      size={size}
      className={cn(
        'aspect-square px-0',
        size === 'sm' && 'w-9',
        size === 'md' && 'w-11',
        size === 'lg' && 'w-12',
        className,
      )}
      {...props}
    >
      {icon}
    </Button>
  );
}
