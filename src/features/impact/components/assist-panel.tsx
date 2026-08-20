'use client';

import { useRef, useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { assistDraftAction } from '../assist';
import type { AssistSuggestion } from '@/lib/ai/scope';

/**
 * The Impact Assistant, in the form.
 *
 * Three deliberate choices about how this behaves, all of which cost
 * convenience:
 *
 *   1. **Nothing happens until asked.** No suggestion on blur, no debounce, no
 *      "improving" while somebody types. The button is the consent, and it
 *      says what it does before it does it.
 *
 *   2. **Each suggestion is applied separately.** There is no "apply all".
 *      Accepting four suggestions with one click is how a category nobody read
 *      ends up on a public story.
 *
 *   3. **The rewrite is shown next to the original, not in place of it.**
 *      Overwriting somebody's own account of what they did with a machine's
 *      version of it — even a faithful one — is the wrong default for a
 *      product about people documenting their own actions.
 *
 * The panel writes into the form's fields directly. The form is uncontrolled,
 * so this is not fighting React for ownership of the values; it is doing the
 * same thing the person would do by typing.
 */
export function AssistPanel({
  locale,
  impactId,
}: {
  locale: string;
  /** Null while the story has never been saved. */
  impactId: string | null;
}) {
  const t = useTranslations('assistant');
  // Slugs are never shown to a person, so the labels come from the same
  // namespaces the form's own selects use.
  const categoryLabel = useTranslations('taxonomy.impactCategory');
  const beneficiaryLabel = useTranslations('taxonomy.beneficiaryType');

  const anchor = useRef<HTMLDivElement>(null);
  const [suggestion, setSuggestion] = useState<AssistSuggestion | null>(null);
  const [tooShort, setTooShort] = useState(false);
  const [applied, setApplied] = useState<Record<string, boolean>>({});
  const [pending, start] = useTransition();

  function form(): HTMLFormElement | null {
    return anchor.current?.closest('form') ?? null;
  }

  function field(name: string): HTMLInputElement | HTMLTextAreaElement | null {
    const element = form()?.elements.namedItem(name);
    return element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement
      ? element
      : null;
  }

  function select(name: string): HTMLSelectElement | null {
    const element = form()?.elements.namedItem(name);
    return element instanceof HTMLSelectElement ? element : null;
  }

  function ask() {
    const story = field('story')?.value ?? '';
    const title = field('title')?.value ?? null;

    // Checked here as well as on the server: below a couple of sentences there
    // is nothing to categorise, and saying so immediately is better than a
    // round trip that returns nothing.
    if (story.trim().length < 40) {
      setSuggestion(null);
      setTooShort(true);
      return;
    }

    setTooShort(false);
    setApplied({});
    start(async () => {
      setSuggestion(await assistDraftAction({ locale, impactId, title, story }));
    });
  }

  function apply(key: string, action: () => void) {
    action();
    setApplied((previous) => ({ ...previous, [key]: true }));
  }

  const anything =
    suggestion &&
    (suggestion.categorySlug ||
      suggestion.secondaryCategorySlug ||
      suggestion.beneficiaryType ||
      suggestion.activity ||
      suggestion.clarifiedStory);

  return (
    <div ref={anchor} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="secondary" size="sm" onClick={ask} disabled={pending}>
          {pending ? t('working') : t('ask')}
        </Button>
        <p className="text-xs text-text-muted">{t('notice')}</p>
      </div>

      {tooShort ? (
        <Card tone="accent">
          <p className="text-sm text-text-muted">{t('tooShort')}</p>
        </Card>
      ) : null}

      {suggestion && !pending ? (
        <Card tone="accent" className="flex flex-col gap-3">
          {suggestion.unavailable ? (
            <p className="text-sm text-text-muted">{t('unavailable')}</p>
          ) : !anything ? (
            <p className="text-sm text-text-muted">{t('nothing')}</p>
          ) : (
            <>
              <p className="text-sm text-text-muted">{t('review')}</p>

              {suggestion.categorySlug ? (
                <Suggestion
                  label={t('fields.category')}
                  value={categoryLabel(suggestion.categorySlug)}
                  applied={applied.category}
                  applyLabel={t('apply')}
                  appliedLabel={t('applied')}
                  onApply={() =>
                    apply('category', () => {
                      const control = select('categorySlug');
                      if (control) control.value = suggestion.categorySlug!;
                    })
                  }
                />
              ) : null}

              {suggestion.secondaryCategorySlug ? (
                <Suggestion
                  label={t('fields.secondaryCategory')}
                  value={categoryLabel(suggestion.secondaryCategorySlug)}
                  applied={applied.secondary}
                  applyLabel={t('apply')}
                  appliedLabel={t('applied')}
                  onApply={() =>
                    apply('secondary', () => {
                      const control = select('secondaryCategorySlug');
                      if (control) control.value = suggestion.secondaryCategorySlug!;
                    })
                  }
                />
              ) : null}

              {suggestion.beneficiaryType ? (
                <Suggestion
                  label={t('fields.beneficiaryType')}
                  value={beneficiaryLabel(suggestion.beneficiaryType)}
                  applied={applied.beneficiary}
                  applyLabel={t('apply')}
                  appliedLabel={t('applied')}
                  onApply={() =>
                    apply('beneficiary', () => {
                      const control = select('beneficiaryType');
                      if (control) control.value = suggestion.beneficiaryType!;
                    })
                  }
                />
              ) : null}

              {/*
                Shown, never applied. The activity phrase has no field of its
                own — it exists to help somebody title their own story, and
                writing it for them would be the assistant putting words in
                their mouth about what they did.
              */}
              {suggestion.activity ? (
                <div className="flex flex-col gap-1 border-t border-border-subtle pt-3">
                  <span className="text-xs text-text-muted">{t('fields.activity')}</span>
                  <span className="text-sm text-text-strong">{suggestion.activity}</span>
                </div>
              ) : null}

              {suggestion.clarifiedStory ? (
                <div className="flex flex-col gap-2 border-t border-border-subtle pt-3">
                  <span className="text-xs text-text-muted">{t('fields.clarified')}</span>
                  <p className="whitespace-pre-wrap rounded-control bg-surface p-3 text-sm">
                    {suggestion.clarifiedStory}
                  </p>
                  <div className="flex items-center gap-3">
                    <Button
                      type="button"
                      variant="quiet"
                      size="sm"
                      disabled={applied.story}
                      onClick={() =>
                        apply('story', () => {
                          const control = field('story');
                          if (control) control.value = suggestion.clarifiedStory!;
                        })
                      }
                    >
                      {applied.story ? t('applied') : t('replace')}
                    </Button>
                    <span className="text-xs text-text-muted">{t('keepYours')}</span>
                  </div>
                </div>
              ) : null}
            </>
          )}
        </Card>
      ) : null}
    </div>
  );
}

function Suggestion({
  label,
  value,
  applied,
  applyLabel,
  appliedLabel,
  onApply,
}: {
  label: string;
  value: string;
  applied?: boolean;
  applyLabel: string;
  appliedLabel: string;
  onApply: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 border-t border-border-subtle pt-3">
      <span className="text-xs text-text-muted">{label}</span>
      <span className="min-w-0 flex-1 text-sm font-medium text-text-strong">{value}</span>
      <Button type="button" variant="quiet" size="sm" disabled={applied} onClick={onApply}>
        {applied ? appliedLabel : applyLabel}
      </Button>
    </div>
  );
}
