import type { Metadata } from 'next';
import { setRequestLocale } from 'next-intl/server';
import { ShellPlaceholder } from '@/components/layout/shell-placeholder';
import { UsersIcon } from '@/components/ui/icons';
import { pageMetadata, type LocaleRouteProps } from '@/lib/i18n/metadata';

export async function generateMetadata({ params }: LocaleRouteProps): Promise<Metadata> {
  const { locale } = await params;
  return pageMetadata(locale, 'people', { pathname: '/people' });
}

export default async function PeoplePage({ params }: LocaleRouteProps) {
  const { locale } = await params;
  setRequestLocale(locale);

  return <ShellPlaceholder page="people" icon={<UsersIcon />} />;
}
