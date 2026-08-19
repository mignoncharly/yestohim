import { getTranslations } from 'next-intl/server';
import { Avatar } from '@/components/ui/avatar';
import { buttonClassName } from '@/components/ui/button';
import { getSessionProfile } from '@/features/auth/session';
import { getPublicAvatarUrl } from '@/features/profiles/avatar';
import { Link } from '@/lib/i18n/navigation';

/**
 * Who is signed in — an avatar that opens the profile, or the way in.
 *
 * No dropdown, and no sign-out button here: one destination does not need a
 * menu, and signing out belongs on the profile, next to the rest of what a
 * person can do with their account, rather than one mis-tap from the language
 * switcher on a phone.
 */
export async function AccountMenu({ locale }: { locale: string }) {
  const t = await getTranslations({ locale, namespace: 'auth' });
  const profile = await getSessionProfile();

  if (!profile) {
    return (
      <Link href="/sign-in" className={buttonClassName({ variant: 'primary', size: 'sm' })}>
        {t('signIn.submit')}
      </Link>
    );
  }

  const avatarUrl = getPublicAvatarUrl(profile.avatarPath);

  return (
    <Link
      href="/profile"
      className="flex items-center rounded-full p-0.5 hover:bg-surface-sunken"
      title={t('account.openProfile')}
    >
      <Avatar
        src={avatarUrl}
        name={profile.displayName}
        fallbackLabel={t('account.you')}
        size="sm"
      />
      <span className="sr-only">{t('account.openProfile')}</span>
    </Link>
  );
}
