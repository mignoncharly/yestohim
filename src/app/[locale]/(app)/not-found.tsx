import { useTranslations } from 'next-intl';
import { buttonClassName } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { CompassIcon } from '@/components/ui/icons';
import { Link } from '@/lib/i18n/navigation';

/**
 * Localized 404, rendered inside the shell so a wrong link never strands
 * someone on a bare page with no way back into the product.
 */
export default function LocaleNotFound() {
  const t = useTranslations('errors.notFound');

  return (
    <EmptyState
      layout="page"
      icon={<CompassIcon />}
      title={t('title')}
      description={t('description')}
      action={
        <Link href="/" className={buttonClassName({ variant: 'secondary' })}>
          {t('action')}
        </Link>
      }
    />
  );
}
