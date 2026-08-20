import type { Metadata } from 'next';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { PageHeader } from '@/components/layout/page-header';
import { SubmitButton } from '@/components/forms/submit-button';
import { Badge } from '@/components/ui/badge';
import { buttonClassName } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { InfoIcon } from '@/components/ui/icons';
import { requireProfile } from '@/features/auth/session';
import { dismissNotificationAction, markAllReadAction } from '@/features/notifications/actions';
import { listNotificationsPage } from '@/features/notifications/queries';
import { Link } from '@/lib/i18n/navigation';
import { notificationHref } from '@/lib/validation/notification';
import type { LocaleRouteProps } from '@/lib/i18n/metadata';
import { readCursorParam } from '@/lib/pagination';
import { ShowMore } from '@/components/ui/show-more';
import { cn } from '@/lib/utils/cn';

export async function generateMetadata({ params }: LocaleRouteProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'notifications' });
  return { title: t('title'), robots: { index: false } };
}

/**
 * The notification centre.
 *
 * Every line is composed here, in the reader's own language, from a type and
 * an id — the stored row carries no words at all. That is what lets the same
 * notification be safe on a lock screen and useful on this page: the sentence
 * only exists once somebody is signed in and looking at it.
 */
interface NotificationsPageProps extends LocaleRouteProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function NotificationsPage({
  params,
  searchParams,
}: NotificationsPageProps) {
  const { locale } = await params;
  setRequestLocale(locale);

  await requireProfile(locale, { next: '/notifications' });

  const cursor = readCursorParam(await searchParams);

  const [page, t, format, common] = await Promise.all([
    listNotificationsPage({ limit: 25, cursor }),
    getTranslations({ locale, namespace: 'notifications' }),
    getFormatter({ locale }),
    getTranslations({ locale, namespace: 'common' }),
  ]);

  const items = page.items;

  const unread = items.filter((item) => !item.readAt).length;

  return (
    <>
      <PageHeader
        title={t('title')}
        description={t('description')}
        action={
          <Link
            href="/notifications/preferences"
            className={buttonClassName({ variant: 'secondary', size: 'sm' })}
          >
            {t('preferences.link')}
          </Link>
        }
      />

      {items.length === 0 ? (
        <EmptyState
          layout="page"
          icon={<InfoIcon />}
          title={t('empty.title')}
          description={t('empty.description')}
        />
      ) : (
        <div className="flex flex-col gap-4">
          {unread > 0 ? (
            <form action={markAllReadAction} className="flex justify-end">
              <input type="hidden" name="locale" value={locale} />
              <SubmitButton variant="quiet" size="sm" pendingLabel={t('working')}>
                {t('markAllRead')}
              </SubmitButton>
            </form>
          ) : null}

          <ul className="flex flex-col gap-3">
            {items.map((item) => (
              <Card
                as="li"
                key={item.id}
                className={cn('flex flex-wrap items-start gap-3', !item.readAt && 'border-accent')}
              >
                <div className="min-w-0 flex-1">
                  <Link
                    href={notificationHref(item.type, item.entityId, item.payload)}
                    className="font-medium text-text-strong hover:underline"
                  >
                    {t(`types.${item.type.replace('.', '_')}`)}
                  </Link>
                  <p className="mt-1 text-xs text-text-muted">
                    {format.relativeTime(new Date(item.createdAt))}
                  </p>
                </div>

                {!item.readAt ? <Badge tone="accent">{t('new')}</Badge> : null}

                <form action={dismissNotificationAction}>
                  <input type="hidden" name="locale" value={locale} />
                  <input type="hidden" name="notificationId" value={item.id} />
                  <SubmitButton variant="quiet" size="sm" pendingLabel={t('working')}>
                    {t('dismiss')}
                  </SubmitButton>
                </form>
              </Card>
            ))}
          </ul>

          <ShowMore
            href={
              page.nextCursor
                ? `/notifications?cursor=${encodeURIComponent(page.nextCursor)}`
                : null
            }
            label={common('showMore')}
            startHref={cursor ? '/notifications' : undefined}
            startLabel={common('backToStart')}
          />
        </div>
      )}
    </>
  );
}
