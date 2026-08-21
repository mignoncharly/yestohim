import { getTranslations } from 'next-intl/server';
import { Link } from '@/lib/i18n/navigation';

/**
 * The legal footer.
 *
 * It exists because §5 DDG asks for the operator to be reachable in two clicks
 * from anywhere, and until Phase 20 the only links to `/terms` and `/privacy`
 * in the whole product were inside the sign-up form's consent sentence — which
 * meant somebody who already had an account could not find either.
 *
 * Deliberately plain and at the very bottom. A footer is not a navigation
 * surface here: there are no marketing links, no social icons and no
 * newsletter box, because none of those are things this product does.
 */
export async function LegalFooter({ locale }: { locale: string }) {
  const t = await getTranslations({ locale, namespace: 'legal' });

  return (
    <footer className="mt-12 border-t border-border-subtle px-4 py-6 sm:px-6 lg:px-8">
      <nav aria-label={t('footerLabel')}>
        <ul className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs text-text-muted">
          {(
            [
              ['/impressum', 'impressum.title'],
              ['/privacy', 'privacy.title'],
              ['/terms', 'terms.title'],
            ] as const
          ).map(([href, key]) => (
            <li key={href}>
              <Link href={href} className="hover:text-text-strong hover:underline">
                {t(key)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </footer>
  );
}
