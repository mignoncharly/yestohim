'use server';

import { revalidatePath } from 'next/cache';
import { isSupabaseConfigured } from '@/lib/env';
import { getPathname } from '@/lib/i18n/navigation';
import { routing } from '@/lib/i18n/routing';
import { createClient } from '@/lib/supabase/server';
import { formError, formSuccess, fromZodError, type FormState } from '@/lib/forms/state';
import { localeParamSchema, optionalTextSchema, uuidSchema } from '@/lib/validation/common';
import type { Locale } from '@/lib/validation/enums';
import { z } from 'zod';

/**
 * Replication.
 *
 * Two steps, deliberately separated. Declaring is cheap — "I want to do this
 * too" — and creates no lineage. Linking the story you actually wrote is what
 * makes it part of the chain, and the database checks that the story is
 * genuinely yours before it will draw the edge.
 *
 * Keeping them apart is what stops the chain from filling up with
 * intentions. A lineage of things people meant to do would say nothing, and
 * the whole point of this phase is a claim that has to be worth something.
 */

function localeFrom(form: FormData): Locale {
  const parsed = localeParamSchema.safeParse(form.get('locale'));
  return parsed.success ? parsed.data : routing.defaultLocale;
}

const declareSchema = z.object({
  impactId: uuidSchema,
  note: optionalTextSchema(2_000),
});

const linkSchema = z.object({
  impactId: uuidSchema,
  replicaImpactId: uuidSchema,
});

export async function declareReplicationAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isSupabaseConfigured()) return formError('auth.errors.notConfigured');
  const locale = localeFrom(form);

  const parsed = declareSchema.safeParse({
    impactId: form.get('impactId'),
    note: form.get('note') ?? '',
  });
  if (!parsed.success) return fromZodError(parsed.error, 'ripple.errors.declareFailed');

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return formError('auth.errors.notAuthenticated');

  const { error } = await supabase.from('impact_replications').insert({
    source_impact_id: parsed.data.impactId,
    declared_by: user.id,
    note: parsed.data.note,
    status: 'intent',
  });

  if (error) return formError('ripple.errors.declareFailed');

  revalidatePath(getPathname({ href: `/impact/${parsed.data.impactId}`, locale }));
  return formSuccess('ripple.declared');
}

/**
 * Pointing at the story you wrote.
 *
 * The database refuses a story that is not yours, and refuses a link that
 * would close a loop in the lineage. Both checks live there rather than here
 * because a chain that can lie is worse than no chain.
 */
export async function linkReplicaAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isSupabaseConfigured()) return formError('auth.errors.notConfigured');
  const locale = localeFrom(form);

  const parsed = linkSchema.safeParse({
    impactId: form.get('impactId'),
    replicaImpactId: form.get('replicaImpactId'),
  });
  if (!parsed.success) return fromZodError(parsed.error, 'ripple.errors.linkFailed');

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return formError('auth.errors.notAuthenticated');

  const { error } = await supabase
    .from('impact_replications')
    .update({ replica_impact_id: parsed.data.replicaImpactId, status: 'completed' })
    .eq('source_impact_id', parsed.data.impactId)
    .eq('declared_by', user.id);

  if (error) {
    // The trigger raises for a story that is not yours and for a link that
    // would close a loop; both mean "not this one", which is all a person
    // needs to be told.
    return formError('ripple.errors.linkFailed');
  }

  revalidatePath(getPathname({ href: `/impact/${parsed.data.impactId}`, locale }));
  return formSuccess('ripple.linked');
}

export async function withdrawReplicationAction(form: FormData): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const locale = localeFrom(form);

  const impactId = uuidSchema.safeParse(form.get('impactId'));
  if (!impactId.success) return;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  const { data: existing } = await supabase
    .from('impact_replications')
    .select('replica_impact_id')
    .eq('source_impact_id', impactId.data)
    .eq('declared_by', user.id)
    .maybeSingle();

  await supabase
    .from('impact_replications')
    .delete()
    .eq('source_impact_id', impactId.data)
    .eq('declared_by', user.id);

  // The lineage edge goes with the declaration: withdrawing means the claim is
  // no longer being made, and a chain still asserting it would be stale.
  if (existing?.replica_impact_id) {
    await supabase
      .from('impact_relations')
      .delete()
      .eq('parent_impact_id', impactId.data)
      .eq('child_impact_id', existing.replica_impact_id);
  }

  revalidatePath(getPathname({ href: `/impact/${impactId.data}`, locale }));
}
