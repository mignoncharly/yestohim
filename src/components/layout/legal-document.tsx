import { getTranslations } from 'next-intl/server';
import { PageHeader } from '@/components/layout/page-header';
import { Card } from '@/components/ui/card';

/**
 * A legal document.
 *
 * Terms, the privacy notice and the Impressum are the same shape: a title, a
 * date, and a list of sections each with a heading and some paragraphs. One
 * component rather than three near-identical pages, so a change to how these
 * read happens once.
 *
 * The copy lives in `src/locales/*.json` like everything else. That is not
 * only consistency: a privacy notice that exists in one language on a product
 * used in three is a privacy notice that has not been given to two thirds of
 * the people it is about.
 *
 * Sections are read with `t.raw` because they are arrays. The i18n test treats
 * an array as a leaf and checks its entries, so a section missing from French
 * still fails the build.
 */
interface Section {
  title: string;
  body: string[];
}

export async function LegalDocument({
  locale,
  namespace,
  children,
}: {
  locale: string;
  /** `legal.terms`, `legal.privacy`, `legal.impressum`. */
  namespace: string;
  /** Rendered after the sections — the operator block on the Impressum. */
  children?: React.ReactNode;
}) {
  const [t, common] = await Promise.all([
    getTranslations({ locale, namespace }),
    getTranslations({ locale, namespace: 'legal' }),
  ]);

  const sections = t.raw('sections') as Section[];

  return (
    <>
      <PageHeader title={t('title')} description={t('description')} />

      <div className="flex flex-col gap-6">
        <p className="text-sm text-text-muted">
          {common('updated', { date: common('updatedDate') })}
        </p>

        {children}

        {sections.map((section) => (
          <Card as="section" key={section.title}>
            <h2 className="text-base font-semibold">{section.title}</h2>
            <div className="mt-3 flex flex-col gap-3">
              {section.body.map((paragraph) => (
                <p key={paragraph} className="text-pretty text-sm leading-relaxed text-text-muted">
                  {paragraph}
                </p>
              ))}
            </div>
          </Card>
        ))}
      </div>
    </>
  );
}
