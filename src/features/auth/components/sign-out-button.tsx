'use client';

import { useTranslations } from 'next-intl';
import { SubmitButton } from '@/components/forms/submit-button';
import { signOutAction } from '../actions';

/**
 * Signing out is a POST, never a link.
 *
 * A GET that ends someone's session can be triggered by any image tag on any
 * page they visit. It is a small annoyance rather than a breach, but there is
 * no reason to accept it when a form costs the same.
 */
export function SignOutButton({
  locale,
  block = false,
  variant = 'secondary',
}: {
  locale: string;
  block?: boolean;
  variant?: 'secondary' | 'quiet';
}) {
  const t = useTranslations('auth.signOut');

  return (
    <form action={signOutAction}>
      <input type="hidden" name="locale" value={locale} />
      <SubmitButton variant={variant} block={block} pendingLabel={t('pending')}>
        {t('label')}
      </SubmitButton>
    </form>
  );
}
