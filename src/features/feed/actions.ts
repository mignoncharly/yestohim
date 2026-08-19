'use server';

import { revalidatePath } from 'next/cache';
import { isSupabaseConfigured } from '@/lib/env';
import { getPathname } from '@/lib/i18n/navigation';
import { routing } from '@/lib/i18n/routing';
import { createClient } from '@/lib/supabase/server';
import { localeParamSchema, uuidSchema } from '@/lib/validation/common';
import { reactionTypeSchema, type Locale } from '@/lib/validation/enums';

/**
 * Reactions.
 *
 * Four separate statements, never one: "this helped someone", "this inspired
 * me", "I want to help too" and "I replicated this" are different claims about
 * what an action did, and storing them as one counter would throw away the
 * only part worth keeping. A person can hold several at once, and each is
 * independently undoable.
 *
 * Nothing here writes a total anywhere. The tallies are derived by a view when
 * someone looks, and the feed's ranking cannot see them at all.
 */
export async function toggleReactionAction(form: FormData): Promise<void> {
  if (!isSupabaseConfigured()) return;

  const localeParsed = localeParamSchema.safeParse(form.get('locale'));
  const locale: Locale = localeParsed.success ? localeParsed.data : routing.defaultLocale;

  const impactId = uuidSchema.safeParse(form.get('impactId'));
  const reaction = reactionTypeSchema.safeParse(form.get('reaction'));
  if (!impactId.success || !reaction.success) return;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  const { data: existing } = await supabase
    .from('impact_reactions')
    .select('id')
    .eq('impact_id', impactId.data)
    .eq('profile_id', user.id)
    .eq('reaction_type', reaction.data)
    .maybeSingle();

  if (existing) {
    await supabase.from('impact_reactions').delete().eq('id', existing.id);
  } else {
    // The insert policy re-checks that the story is readable, so a reaction
    // cannot be used to probe whether a private story exists.
    await supabase.from('impact_reactions').insert({
      impact_id: impactId.data,
      profile_id: user.id,
      reaction_type: reaction.data,
    });
  }

  revalidatePath(getPathname({ href: `/impact/${impactId.data}`, locale }));
}
