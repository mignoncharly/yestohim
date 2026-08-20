import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { routing } from './routing';

/**
 * The primary destinations, each with a `pages.<name>` namespace.
 *
 * This list used to live in `ShellPlaceholder`, the Phase 1 scaffolding whose
 * own docstring said it "disappears with the last of them". Phase 18 built
 * `/people` for real and deleted it; the type stayed, because it is a genuine
 * contract between the router and the message catalogue, and it was only ever
 * housed in that file by accident of being written there first.
 */
export type ShellPage =
  | 'home'
  | 'discover'
  | 'needs'
  | 'people'
  | 'communities'
  | 'profile';

/**
 * Route params shared by every page under `src/app/[locale]`.
 *
 * `locale` is `string`, not `AppLocale`, because Next generates its own
 * `LayoutProps`/`PageProps` from the folder name and validates ours against
 * them at build time — a narrower type here is a build error. The value is
 * narrowed once, in `[locale]/layout.tsx`, which calls `notFound()` for
 * anything outside `routing.locales`; nothing below it renders otherwise.
 */
export interface LocaleRouteProps {
  params: Promise<{ locale: string }>;
}

/**
 * Per-page metadata, translated.
 *
 * `alternates` is filled in for every page, not only public ones: the public
 * Impact Stories of Phase 8 need one canonical URL per language, and the habit
 * of emitting `hreflang` from the start is cheaper than retro-fitting it.
 * `x-default` points at the default locale, which is what a crawler that
 * matches none of the three should be sent to.
 */
export async function pageMetadata(
  locale: string,
  page: ShellPage,
  {
    pathname = '',
    /**
     * Set to false on the home page. Next only applies a layout's title
     * template to *child* segments, and `[locale]/page.tsx` sits in the same
     * segment as the layout that defines it — so a title set here would render
     * bare ("Start" rather than "Start · Impact Network"). Falling back to the
     * layout's default title gives the home page the better string anyway:
     * the product name and its promise.
     */
    ownTitle = true,
  }: { pathname?: string; ownTitle?: boolean } = {},
): Promise<Metadata> {
  const t = await getTranslations({ locale, namespace: `pages.${page}` });

  return {
    ...(ownTitle ? { title: t('title') } : {}),
    description: t('description'),
    alternates: {
      canonical: `/${locale}${pathname}`,
      languages: {
        ...Object.fromEntries(routing.locales.map((value) => [value, `/${value}${pathname}`])),
        'x-default': `/${routing.defaultLocale}${pathname}`,
      },
    },
  };
}
