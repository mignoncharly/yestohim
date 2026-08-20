'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { isSupabaseConfigured } from '@/lib/env';
import { getPathname } from '@/lib/i18n/navigation';
import { routing } from '@/lib/i18n/routing';
import { createClient } from '@/lib/supabase/server';
import { formError, formSuccess, fromZodError, type FormState } from '@/lib/forms/state';
import { ageNotConfirmedError, isAgeAttestationRefusal } from '@/features/safety/age';
import { screenAndQueue } from '@/lib/moderation';
import { localeParamSchema, uuidSchema } from '@/lib/validation/common';
import type { Locale } from '@/lib/validation/enums';
import { formValues } from '@/lib/validation/profile';
import {
  helpOfferSchema,
  helpOfferTransitionSchema,
  needMessageSchema,
  needResolutionSchema,
  needSchema,
  needTransitionSchema,
} from '@/lib/validation/need';

/**
 * Need and Help Offer writes.
 *
 * No action here decides who may take a lifecycle step. Every status change is
 * a plain `update`, and a database trigger accepts or refuses it based on the
 * transition and on `auth.uid()` — so a helper cannot accept their own offer
 * and nothing can jump from `offered` to `completed`, whatever this file does.
 * That also means these functions stay short: they parse, they write, and the
 * workflow lives where it can be enforced.
 */

function localeFrom(form: FormData): Locale {
  const parsed = localeParamSchema.safeParse(form.get('locale'));
  return parsed.success ? parsed.data : routing.defaultLocale;
}

function localePath(locale: Locale, href: string): string {
  return getPathname({ href, locale });
}

const NOT_CONFIGURED = formError('auth.errors.notConfigured');
const NOT_SIGNED_IN = formError('auth.errors.notAuthenticated');

async function categoryIdFor(
  supabase: Awaited<ReturnType<typeof createClient>>,
  slug: string | null,
): Promise<string | null> {
  if (!slug) return null;
  const { data } = await supabase
    .from('impact_categories')
    .select('id')
    .eq('slug', slug)
    .maybeSingle();
  return data?.id ?? null;
}

function readNeedForm(form: FormData) {
  return needSchema.safeParse({
    title: form.get('title'),
    description: form.get('description'),
    categorySlug: form.get('categorySlug') ?? '',
    communityId: form.get('communityId') ?? '',
    audience: form.get('audience'),
    urgency: form.get('urgency'),
    isRemote: form.get('isRemote') === 'on',
    city: form.get('city') ?? '',
    region: form.get('region') ?? '',
    countryCode: form.get('countryCode') ?? '',
    languageCodes: formValues(form, 'languageCodes'),
    visibility: form.get('visibility'),
    isAnonymous: form.get('isAnonymous') === 'on',
  });
}

export async function createNeedAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isSupabaseConfigured()) return NOT_CONFIGURED;
  const locale = localeFrom(form);

  const parsed = readNeedForm(form);
  if (!parsed.success) return fromZodError(parsed.error, 'need.errors.saveFailed');

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NOT_SIGNED_IN;

  const { data: created, error } = await supabase
    .from('needs')
    .insert({
      author_id: user.id,
      title: parsed.data.title,
      description: parsed.data.description,
      category_id: await categoryIdFor(supabase, parsed.data.categorySlug),
      community_id: parsed.data.communityId,
      audience: parsed.data.audience,
      urgency: parsed.data.urgency,
      is_remote: parsed.data.isRemote,
      city: parsed.data.city,
      region: parsed.data.region,
      country_code: parsed.data.countryCode,
      language_codes: parsed.data.languageCodes,
      visibility: parsed.data.visibility,
      is_anonymous: parsed.data.isAnonymous,
      // Unlike an Impact Story, a Need is published on creation. A request for
      // help sitting in a drafts folder helps nobody, and the thing that
      // protects the person asking is `is_anonymous`, not delay.
      status: 'open',
    })
    .select('id')
    .single();

  // The age floor. A public request by an account that has not confirmed it
  // is refused by a trigger, and that refusal deserves a sentence somebody can
  // act on rather than "we could not save that".
  if (isAgeAttestationRefusal(error)) return ageNotConfirmedError();
  if (error || !created) return formError('need.errors.saveFailed');

  // A Need has no draft state — it is live as soon as it exists — so a public
  // one is screenable immediately. A community-only or private request is not
  // sent anywhere.
  await screenAndQueue(
    { type: 'need', id: created.id },
    {
      title: parsed.data.title,
      body: parsed.data.description,
      visibility: parsed.data.visibility,
      status: 'published',
    },
    'publication',
  );

  redirect(localePath(locale, `/needs/${created.id}`));
}

export async function updateNeedAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isSupabaseConfigured()) return NOT_CONFIGURED;
  const locale = localeFrom(form);

  const needId = uuidSchema.safeParse(form.get('needId'));
  if (!needId.success) return formError('need.errors.saveFailed');

  const parsed = readNeedForm(form);
  if (!parsed.success) return fromZodError(parsed.error, 'need.errors.saveFailed');

  const supabase = await createClient();
  const { error } = await supabase
    .from('needs')
    .update({
      title: parsed.data.title,
      description: parsed.data.description,
      category_id: await categoryIdFor(supabase, parsed.data.categorySlug),
      community_id: parsed.data.communityId,
      audience: parsed.data.audience,
      urgency: parsed.data.urgency,
      is_remote: parsed.data.isRemote,
      city: parsed.data.city,
      region: parsed.data.region,
      country_code: parsed.data.countryCode,
      language_codes: parsed.data.languageCodes,
      visibility: parsed.data.visibility,
      is_anonymous: parsed.data.isAnonymous,
    })
    .eq('id', needId.data);

  // Same trigger, reached the other way: a private request being made public.
  if (isAgeAttestationRefusal(error)) return ageNotConfirmedError();
  if (error) return formError('need.errors.saveFailed');

  revalidatePath(localePath(locale, `/needs/${needId.data}`));
  return formSuccess('need.edit.saved');
}

/** "I can help." */
export async function offerHelpAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isSupabaseConfigured()) return NOT_CONFIGURED;
  const locale = localeFrom(form);

  const parsed = helpOfferSchema.safeParse({
    needId: form.get('needId'),
    message: form.get('message') ?? '',
  });
  if (!parsed.success) return fromZodError(parsed.error, 'need.errors.offerFailed');

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NOT_SIGNED_IN;

  const { error } = await supabase.from('help_offers').insert({
    need_id: parsed.data.needId,
    helper_id: user.id,
    message: parsed.data.message,
    // Phase 11. Set from a query parameter the recommendation link carries, so
    // "did matching produce help" is answerable without recording what anybody
    // was shown or what they scrolled past.
    from_match: form.get('fromMatch') === 'true',
  });

  if (error) {
    // The insert guard refuses an offer on your own Need, on a closed Need, or
    // a second offer from the same person. One message covers all three
    // because in each case the answer is the same: not this one, not now.
    return formError('need.errors.offerFailed');
  }

  revalidatePath(localePath(locale, `/needs/${parsed.data.needId}`));
  return formSuccess('need.offer.sent');
}

/**
 * Every step of the offer lifecycle.
 *
 * One action for all of them: the transition and the actor are checked by the
 * trigger, so branching per status here would only duplicate a rule that lives
 * somewhere it can actually be enforced.
 */
export async function transitionOfferAction(form: FormData): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const locale = localeFrom(form);

  const parsed = helpOfferTransitionSchema.safeParse({
    offerId: form.get('offerId'),
    status: form.get('status'),
  });
  if (!parsed.success) return;

  const supabase = await createClient();
  const { data: offer } = await supabase
    .from('help_offers')
    .select('need_id')
    .eq('id', parsed.data.offerId)
    .maybeSingle();

  await supabase
    .from('help_offers')
    .update({ status: parsed.data.status })
    .eq('id', parsed.data.offerId);

  if (offer) revalidatePath(localePath(locale, `/needs/${offer.need_id}`));
}

export async function transitionNeedAction(form: FormData): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const locale = localeFrom(form);

  const parsed = needTransitionSchema.safeParse({
    needId: form.get('needId'),
    status: form.get('status'),
  });
  if (!parsed.success) return;

  const supabase = await createClient();
  await supabase.from('needs').update({ status: parsed.data.status }).eq('id', parsed.data.needId);

  revalidatePath(localePath(locale, `/needs/${parsed.data.needId}`));
}

/**
 * Resolving a Need by linking the Impact Story that came out of it.
 *
 * This is the join between the two pillars: the request that was made and the
 * documented difference it produced. The database checks that the story comes
 * from someone who actually took part, so a resolution cannot be attached to
 * an unrelated story to make a Need look answered.
 */
export async function resolveNeedAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isSupabaseConfigured()) return NOT_CONFIGURED;
  const locale = localeFrom(form);

  const parsed = needResolutionSchema.safeParse({
    needId: form.get('needId'),
    impactId: form.get('impactId'),
  });
  if (!parsed.success) return fromZodError(parsed.error, 'need.errors.resolveFailed');

  const supabase = await createClient();
  const { error } = await supabase
    .from('needs')
    .update({ status: 'resolved', resolved_impact_id: parsed.data.impactId })
    .eq('id', parsed.data.needId);

  if (error) return formError('need.errors.resolveFailed');

  revalidatePath(localePath(locale, `/needs/${parsed.data.needId}`));
  return formSuccess('need.resolve.done');
}

export async function sendNeedMessageAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isSupabaseConfigured()) return NOT_CONFIGURED;
  const locale = localeFrom(form);

  const parsed = needMessageSchema.safeParse({
    helpOfferId: form.get('helpOfferId'),
    body: form.get('body'),
  });
  if (!parsed.success) return fromZodError(parsed.error, 'need.errors.messageFailed');

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NOT_SIGNED_IN;

  const { data: offer } = await supabase
    .from('help_offers')
    .select('need_id')
    .eq('id', parsed.data.helpOfferId)
    .maybeSingle();

  if (!offer) return formError('need.errors.messageFailed');

  const { error } = await supabase.from('need_messages').insert({
    need_id: offer.need_id,
    help_offer_id: parsed.data.helpOfferId,
    author_id: user.id,
    body: parsed.data.body,
  });

  if (error) return formError('need.errors.messageFailed');

  revalidatePath(localePath(locale, `/needs/${offer.need_id}`));
  return formSuccess('need.message.sent');
}

/** Retracting a message. It can be taken back; it cannot be rewritten. */
export async function retractNeedMessageAction(form: FormData): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const locale = localeFrom(form);

  const messageId = uuidSchema.safeParse(form.get('messageId'));
  const needId = uuidSchema.safeParse(form.get('needId'));
  if (!messageId.success) return;

  const supabase = await createClient();
  await supabase
    .from('need_messages')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', messageId.data);

  if (needId.success) revalidatePath(localePath(locale, `/needs/${needId.data}`));
}
