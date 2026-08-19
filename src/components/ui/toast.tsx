'use client';

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { cn } from '@/lib/utils/cn';
import { AlertIcon, CheckIcon, CloseIcon, InfoIcon } from './icons';
import { IconButton } from './button';

export type ToastTone = 'success' | 'info' | 'error';

interface Toast {
  id: string;
  tone: ToastTone;
  message: string;
}

interface ToastContextValue {
  showToast: (message: string, tone?: ToastTone) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const TONE_CLASSES: Record<ToastTone, string> = {
  success: 'border-growth text-growth-text',
  info: 'border-border-strong text-text-default',
  error: 'border-danger text-danger-text',
};

const TONE_ICONS: Record<ToastTone, ReactNode> = {
  success: <CheckIcon />,
  info: <InfoIcon />,
  error: <AlertIcon />,
};

const AUTO_DISMISS_MS = 6_000;

/**
 * Transient feedback.
 *
 * Errors do not auto-dismiss — a message a person may need to act on should
 * not disappear while they are reading it. The region is polite rather than
 * assertive so a screen reader is not interrupted mid-sentence.
 */
export function ToastProvider({
  children,
  dismissLabel,
}: {
  children: ReactNode;
  dismissLabel: string;
}) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const showToast = useCallback(
    (message: string, tone: ToastTone = 'info') => {
      const id = crypto.randomUUID();
      setToasts((current) => [...current, { id, tone, message }]);
      if (tone !== 'error') {
        setTimeout(() => dismiss(id), AUTO_DISMISS_MS);
      }
    },
    [dismiss],
  );

  const value = useMemo(() => ({ showToast }), [showToast]);

  return (
    <ToastContext value={value}>
      {children}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="false"
        className={cn(
          'pointer-events-none fixed inset-x-0 bottom-0 z-50 flex flex-col items-center gap-2 p-4',
          // Clears the mobile bottom navigation.
          'pb-[calc(env(safe-area-inset-bottom)+5.5rem)] md:pb-4 md:items-end',
        )}
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={cn(
              'pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-card border',
              'bg-surface-raised p-3 pl-4 shadow-raised',
              TONE_CLASSES[toast.tone],
            )}
          >
            <span className="mt-0.5 shrink-0 [&>svg]:size-4">{TONE_ICONS[toast.tone]}</span>
            <p className="min-w-0 flex-1 text-sm">{toast.message}</p>
            <IconButton
              variant="quiet"
              size="sm"
              label={dismissLabel}
              icon={<CloseIcon />}
              onClick={() => dismiss(toast.id)}
            />
          </div>
        ))}
      </div>
    </ToastContext>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used inside a ToastProvider.');
  }
  return context;
}
