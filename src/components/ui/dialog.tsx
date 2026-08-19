'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { cn } from '@/lib/utils/cn';
import { IconButton } from './button';
import { CloseIcon } from './icons';

/**
 * Dialog built on the native `<dialog>` element.
 *
 * `showModal()` gives focus trapping, inertness of the background, Escape
 * handling and the top layer for free — all things a hand-rolled overlay gets
 * subtly wrong. On small screens the same component renders as a bottom sheet,
 * which is the right shape for a thumb; on desktop it is a centred dialog.
 */
export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  /** Hides the visual title while keeping it as the accessible name. */
  hideTitle?: boolean;
  footer?: ReactNode;
  closeLabel: string;
  children: ReactNode;
  className?: string;
}

export function Dialog({
  open,
  onClose,
  title,
  description,
  hideTitle = false,
  footer,
  closeLabel,
  children,
  className,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;

    // Fires for Escape and for programmatic close alike, so parent state stays
    // in sync with what the browser actually did.
    const handleClose = () => onClose();
    dialog.addEventListener('close', handleClose);
    return () => dialog.removeEventListener('close', handleClose);
  }, [onClose]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="dialog-title"
      aria-describedby={description ? 'dialog-description' : undefined}
      onClick={(event) => {
        // Clicking the backdrop closes; clicking the panel must not.
        if (event.target === ref.current) onClose();
      }}
      className={cn(
        'w-full max-w-lg bg-transparent p-0 text-text-default',
        'backdrop:bg-sand-950/40 backdrop:backdrop-blur-[2px]',
        // Bottom sheet on mobile, centred dialog from `sm` upwards.
        'mt-auto mb-0 sm:m-auto',
        className,
      )}
    >
      <div
        className={cn(
          'flex max-h-[85dvh] flex-col overflow-hidden bg-surface-raised shadow-raised',
          'rounded-t-card sm:rounded-card',
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-border-subtle p-5 sm:p-6">
          <div className="min-w-0">
            <h2
              id="dialog-title"
              className={cn('text-lg font-semibold', hideTitle && 'sr-only')}
            >
              {title}
            </h2>
            {description ? (
              <p id="dialog-description" className="mt-1 text-sm text-text-muted">
                {description}
              </p>
            ) : null}
          </div>
          <IconButton
            variant="quiet"
            size="sm"
            label={closeLabel}
            icon={<CloseIcon />}
            onClick={onClose}
          />
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-5 sm:p-6">{children}</div>

        {footer ? (
          <div className="border-t border-border-subtle p-5 sm:p-6">{footer}</div>
        ) : null}
      </div>
    </dialog>
  );
}
