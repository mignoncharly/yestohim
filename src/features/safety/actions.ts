'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { isSupabaseConfigured } from '@/lib/env';
import { getPathname } from '@/lib/i18n/navigation';
import { routing } from '@/lib/i18n/routing';
import { createClient } from '@/lib/supabase/server';
import { screenAndQueue } from '@/lib/moderation';
import { formError, formSuccess, fromZodError, type FormState } from '@/lib/forms/state';
import { localeParamSchema, uuidSchema } from '@/lib/validation/common';
import { entityTypeSchema, reportReasonSchema, type Locale } from '@/lib/validation/enums';
import { z } from 'zod';

/**
 * Reporting, blocking, muting, and the data rights.
 *
 * The asymmetry between blocking and muting runs through this file. Blocking
 * is mutual and both people live with it; muting is one-way, silent, and the
 * other person is never told. That is deliberate — it keeps blocking for the
 * cases that deserve it, and gives everybody a low-stakes option for the many
 * that do not.
 */

function localeFrom(form: FormData): Locale {
  const parsed = localeParamSchema.safeParse(form.get('locale'));
  return parsed.success ? parsed.data : routing.defaultLocale;
}

const reportSchema = z.object({
  entityType: entityTypeSchema,
  entityId: uuidSchema,
  reason: reportReasonSchema,
  details: z.string().trim().max(2_000).optional(),
});

/**
 * Filing a report.
 *
 * Two things happen, in this order: the case is opened, and only then is the
 * content screened. A report is a human saying "look at this", and that must
 * not depend on a third-party API being reachable.
 *
 * The screening is a convenience for whoever reviews the queue, never a
 * gatekeeper on whether the report is taken.
 */
export async function reportAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isSupabaseConfigured()) return formError('auth.errors.notConfigured');

  const parsed = reportSchema.safeParse({
    entityType: form.get('entityType'),
    entityId: form.get('entityId'),
    reason: form.get('reason'),
    details: form.get('details') || undefined,
  });
  if (!parsed.success) return fromZodError(parsed.error, 'safety.errors.reportFailed');

  const supabase = await createClient();
  const { error } = await supabase.rpc('file_report', {
    p_entity_type: parsed.data.entityType,
    p_entity_id: parsed.data.entityId,
    p_reason: parsed.data.reason,
    p_details: parsed.data.details ?? null,
  });

  if (error) return formError('safety.errors.reportFailed');

  // Best effort, and after the fact. If the model is unreachable the report
  // still stands — it just reaches a person without a machine's opinion
  // attached.
  const content = await loadContent(supabase, parsed.data.entityType, parsed.data.entityId);
  if (content) {
    await screenAndQueue(
      { type: parsed.data.entityType, id: parsed.data.entityId },
      content,
      'report',
    );
  }

  return formSuccess('safety.report.received');
}

/** Reads the text of a reported thing, if the reporter could see it. */
async function loadContent(
  supabase: Awaited<ReturnType<typeof createClient>>,
  entityType: string,
  entityId: string,
) {
  if (entityType === 'impact') {
    const { data } = await supabase
      .from('impacts')
      .select('title, story, visibility, status')
      .eq('id', entityId)
      .maybeSingle();
    return data
      ? { title: data.title, body: data.story, visibility: data.visibility, status: data.status }
      : null;
  }

  if (entityType === 'need') {
    const { data } = await supabase
      .from('needs')
      .select('title, description, visibility')
      .eq('id', entityId)
      .maybeSingle();
    return data
      ? {
          title: data.title,
          body: data.description,
          visibility: data.visibility,
          status: 'published',
        }
      : null;
  }

  return null;
}

export async function blockAction(form: FormData): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const locale = localeFrom(form);

  const profileId = uuidSchema.safeParse(form.get('profileId'));
  if (!profileId.success) return;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  await supabase
    .from('profile_blocks')
    .insert({ blocker_id: user.id, blocked_id: profileId.data });

  // Back to the listing: the profile they were on is, by design, no longer
  // readable to them.
  redirect(getPathname({ href: '/people', locale }));
}

export async function unblockAction(form: FormData): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const locale = localeFrom(form);

  const profileId = uuidSchema.safeParse(form.get('profileId'));
  if (!profileId.success) return;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  await supabase
    .from('profile_blocks')
    .delete()
    .eq('blocker_id', user.id)
    .eq('blocked_id', profileId.data);

  revalidatePath(getPathname({ href: '/settings/safety', locale }));
}

/** Muting. One-way, and the other person is never told. */
export async function toggleMuteAction(form: FormData): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const locale = localeFrom(form);

  const profileId = uuidSchema.safeParse(form.get('profileId'));
  if (!profileId.success) return;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  const { data: existing } = await supabase
    .from('profile_mutes')
    .select('muted_id')
    .eq('muter_id', user.id)
    .eq('muted_id', profileId.data)
    .maybeSingle();

  if (existing) {
    await supabase
      .from('profile_mutes')
      .delete()
      .eq('muter_id', user.id)
      .eq('muted_id', profileId.data);
  } else {
    await supabase.from('profile_mutes').insert({ muter_id: user.id, muted_id: profileId.data });
  }

  revalidatePath(getPathname({ href: `/people/${profileId.data}`, locale }));
}

// ---------------------------------------------------------------------------
// Data rights
// ---------------------------------------------------------------------------

/**
 * Withdrawing every consent at once.
 *
 * Deliberately separate from deleting the account. Wanting to stop being named
 * in other people's stories is not the same as wanting to leave, and making
 * somebody choose between them would be a dark pattern.
 */
export async function withdrawConsentAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isSupabaseConfigured()) return formError('auth.errors.notConfigured');
  const locale = localeFrom(form);

  const supabase = await createClient();
  const { error } = await supabase.rpc('withdraw_all_consent');
  if (error) return formError('safety.errors.consentFailed');

  revalidatePath(getPathname({ href: '/settings/privacy', locale }));
  return formSuccess('safety.privacy.consentWithdrawn');
}

/**
 * Deleting an account.
 *
 * Typed confirmation rather than a modal, because this is irreversible and the
 * person should have written the word before it happens. The database function
 * withdraws every consent, soft-deletes everything they authored, and removes
 * the auth user, which cascades the rest.
 */
export async function deleteAccountAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isSupabaseConfigured()) return formError('auth.errors.notConfigured');
  const locale = localeFrom(form);

  const confirmation = String(form.get('confirmation') ?? '').trim().toLowerCase();
  const expected = String(form.get('expected') ?? '').trim().toLowerCase();

  if (!expected || confirmation !== expected) {
    return formError('safety.errors.confirmationMismatch');
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc('delete_my_account');
  if (error) return formError('safety.errors.deleteFailed');

  await supabase.auth.signOut();
  redirect(getPathname({ href: '/', locale }));
}

/** Confirming the age floor. Collects an answer, never a date of birth. */
export async function confirmAgeAction(form: FormData): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const locale = localeFrom(form);

  if (form.get('confirmed') !== 'on') return;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  await supabase
    .from('profiles')
    .update({ age_confirmed_at: new Date().toISOString() })
    .eq('id', user.id);

  revalidatePath(getPathname({ href: '/settings/privacy', locale }));
}
