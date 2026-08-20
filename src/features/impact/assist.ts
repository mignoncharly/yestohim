'use server';

import { z } from 'zod';
import { suggestForDraft } from '@/lib/ai/assistant';
import { NO_SUGGESTION, type AssistSuggestion } from '@/lib/ai/scope';
import { isSupabaseConfigured } from '@/lib/env';
import { createClient } from '@/lib/supabase/server';
import { getSessionProfile } from '@/features/auth/session';
import { localeParamSchema, uuidSchema } from '@/lib/validation/common';
import { MAX_STORY_LENGTH, MAX_TITLE_LENGTH } from '@/lib/validation/common';

/**
 * Asking the assistant for suggestions.
 *
 * Returns suggestions. It has no write path — not to the story, not to the
 * form, not to anything — which is how the roadmap's "AI must not publish /
 * auto-confirm / change privacy state" is enforced. There is nothing here that
 * could.
 *
 * The two ownership cases are different and both matter:
 *
 *   - **A story being edited**: read from the database and checked. Somebody
 *     could otherwise pass any id and have the assistant read it back to them
 *     through the suggestions, which would make this a content-disclosure
 *     endpoint wearing a helpful hat.
 *   - **A story not yet saved**: there is no row to check, and none is needed.
 *     The text arrived in this request from the person who typed it.
 */

const requestSchema = z.object({
  locale: localeParamSchema,
  impactId: uuidSchema.nullable(),
  title: z.string().trim().max(MAX_TITLE_LENGTH).nullable(),
  story: z.string().trim().min(1).max(MAX_STORY_LENGTH),
});

export async function assistDraftAction(input: {
  locale: string;
  impactId: string | null;
  title: string | null;
  story: string;
}): Promise<AssistSuggestion> {
  if (!isSupabaseConfigured()) return NO_SUGGESTION;

  const parsed = requestSchema.safeParse(input);
  if (!parsed.success) return NO_SUGGESTION;

  const session = await getSessionProfile();
  if (!session) return NO_SUGGESTION;

  const supabase = await createClient();

  let isOwnDraft = true;
  let status = 'draft';

  if (parsed.data.impactId) {
    const { data } = await supabase
      .from('impacts')
      .select('author_id, status')
      .eq('id', parsed.data.impactId)
      .maybeSingle();

    // No row, or somebody else's: refuse rather than fall back to treating the
    // submitted text as an unsaved draft, which would make the id meaningless.
    if (!data) return NO_SUGGESTION;
    isOwnDraft = data.author_id === session.id;
    status = data.status;
  }

  const { data: categories } = await supabase
    .from('impact_categories')
    .select('slug')
    .eq('is_active', true)
    .order('sort_order');

  const categorySlugs = (categories ?? []).map((row) => row.slug);
  if (categorySlugs.length === 0) return NO_SUGGESTION;

  return suggestForDraft({
    isOwnDraft,
    status,
    title: parsed.data.title,
    body: parsed.data.story,
    categorySlugs,
    locale: parsed.data.locale,
  });
}
