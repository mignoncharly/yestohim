'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { isSupabaseConfigured } from '@/lib/env';
import { getPathname } from '@/lib/i18n/navigation';
import { routing } from '@/lib/i18n/routing';
import { createClient } from '@/lib/supabase/server';
import { uploadUserAsset } from '@/lib/storage';
import { screenAndQueue } from '@/lib/moderation';
import { formError, formSuccess, fromZodError, type FormState } from '@/lib/forms/state';
import { ageNotConfirmedError, isAgeAttestationRefusal } from '@/features/safety/age';
import { localeParamSchema, uuidSchema } from '@/lib/validation/common';
import type { ImpactTrustState, Locale } from '@/lib/validation/enums';
import { formValues } from '@/lib/validation/profile';
import {
  beneficiarySchema,
  confirmationSchema,
  consentDecisionSchema,
  impactSchema,
  mediaAltTextSchema,
  recognitionSchema,
} from '@/lib/validation/impact';

/**
 * Impact Story and Recognition writes.
 *
 * The load-bearing rule: **no action here ever writes `trust_state`.** It is
 * guarded by a database trigger and reachable only through `confirm_impact()`,
 * which authorises against the caller rather than trusting this layer. An
 * author publishing their own story gets `self_reported` and nothing else,
 * because a claim you make about yourself is exactly that.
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

/** Resolves category slugs to ids without the browser ever handling a key. */
async function categoryIds(
  supabase: Awaited<ReturnType<typeof createClient>>,
  slugs: readonly (string | null)[],
): Promise<(string | null)[]> {
  const wanted = slugs.filter((slug): slug is string => Boolean(slug));
  if (wanted.length === 0) return slugs.map(() => null);

  const { data } = await supabase
    .from('impact_categories')
    .select('id, slug')
    .in('slug', wanted);

  const bySlug = new Map((data ?? []).map((row) => [row.slug, row.id]));
  return slugs.map((slug) => (slug ? (bySlug.get(slug) ?? null) : null));
}

function readImpactForm(form: FormData) {
  return impactSchema.safeParse({
    title: form.get('title'),
    story: form.get('story'),
    categorySlug: form.get('categorySlug') ?? '',
    secondaryCategorySlug: form.get('secondaryCategorySlug') ?? '',
    communityId: form.get('communityId') ?? '',
    happenedOn: form.get('happenedOn') ?? '',
    city: form.get('city') ?? '',
    region: form.get('region') ?? '',
    countryCode: form.get('countryCode') ?? '',
    visibility: form.get('visibility'),
    confirmationRequested: form.get('confirmationRequested') === 'on',
  });
}

function readBeneficiaryForm(form: FormData) {
  const isAnonymous = form.get('isAnonymous') === 'on';
  return beneficiarySchema.safeParse({
    beneficiaryType: form.get('beneficiaryType'),
    isAnonymous,
    // Anonymity is not a rendering choice: the identifying fields are dropped
    // here, before they reach the database, and the database refuses them too.
    beneficiaryProfileId: isAnonymous ? '' : (form.get('beneficiaryProfileId') ?? ''),
    label: isAnonymous ? '' : (form.get('beneficiaryLabel') ?? ''),
    peopleCount: form.get('peopleCount') ?? '',
  });
}

export async function createImpactAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isSupabaseConfigured()) return NOT_CONFIGURED;
  const locale = localeFrom(form);

  const parsed = readImpactForm(form);
  if (!parsed.success) return fromZodError(parsed.error, 'impact.errors.saveFailed');

  const beneficiary = readBeneficiaryForm(form);
  if (!beneficiary.success) return fromZodError(beneficiary.error, 'impact.errors.saveFailed');

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NOT_SIGNED_IN;

  const [categoryId, secondaryCategoryId] = await categoryIds(supabase, [
    parsed.data.categorySlug,
    parsed.data.secondaryCategorySlug,
  ]);

  const { data: created, error } = await supabase
    .from('impacts')
    .insert({
      author_id: user.id,
      title: parsed.data.title,
      story: parsed.data.story,
      category_id: categoryId,
      secondary_category_id: secondaryCategoryId,
      community_id: parsed.data.communityId,
      happened_on: parsed.data.happenedOn,
      city: parsed.data.city,
      region: parsed.data.region,
      country_code: parsed.data.countryCode,
      visibility: parsed.data.visibility,
      beneficiary_disclosure: beneficiary.data.isAnonymous ? 'anonymous' : 'named',
      confirmation_requested: parsed.data.confirmationRequested,
      // Always a draft. Publishing is a second, deliberate act — a story about
      // someone else should never go out on the same click that wrote it.
      status: 'draft',
    })
    .select('id')
    .single();

  if (error || !created) return formError('impact.errors.saveFailed');

  const { error: beneficiaryError } = await supabase.from('impact_beneficiaries').insert({
    impact_id: created.id,
    beneficiary_type: beneficiary.data.beneficiaryType,
    beneficiary_profile_id: beneficiary.data.beneficiaryProfileId,
    label: beneficiary.data.label,
    people_count: beneficiary.data.peopleCount,
    is_anonymous: beneficiary.data.isAnonymous,
    // Naming a real account starts a consent conversation; it never assumes.
    consent_state: beneficiary.data.beneficiaryProfileId ? 'pending' : 'not_required',
  });

  if (beneficiaryError) return formError('impact.errors.saveFailed');

  redirect(localePath(locale, `/impact/${created.id}/edit`));
}

export async function updateImpactAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isSupabaseConfigured()) return NOT_CONFIGURED;
  const locale = localeFrom(form);

  const impactId = uuidSchema.safeParse(form.get('impactId'));
  if (!impactId.success) return formError('impact.errors.saveFailed');

  const parsed = readImpactForm(form);
  if (!parsed.success) return fromZodError(parsed.error, 'impact.errors.saveFailed');

  const beneficiary = readBeneficiaryForm(form);
  if (!beneficiary.success) return fromZodError(beneficiary.error, 'impact.errors.saveFailed');

  const supabase = await createClient();
  const [categoryId, secondaryCategoryId] = await categoryIds(supabase, [
    parsed.data.categorySlug,
    parsed.data.secondaryCategorySlug,
  ]);

  // No author_id filter: the UPDATE policy already restricts this to the
  // author's own rows, and repeating it here would suggest the policy is
  // optional.
  const { error } = await supabase
    .from('impacts')
    .update({
      title: parsed.data.title,
      story: parsed.data.story,
      category_id: categoryId,
      secondary_category_id: secondaryCategoryId,
      community_id: parsed.data.communityId,
      happened_on: parsed.data.happenedOn,
      city: parsed.data.city,
      region: parsed.data.region,
      country_code: parsed.data.countryCode,
      visibility: parsed.data.visibility,
      beneficiary_disclosure: beneficiary.data.isAnonymous ? 'anonymous' : 'named',
      confirmation_requested: parsed.data.confirmationRequested,
    })
    .eq('id', impactId.data);

  // A published story being switched to public meets the age trigger here.
  if (isAgeAttestationRefusal(error)) return ageNotConfirmedError();
  if (error) return formError('impact.errors.saveFailed');

  const { data: existing } = await supabase
    .from('impact_beneficiaries')
    .select('id, beneficiary_profile_id, consent_state')
    .eq('impact_id', impactId.data)
    .limit(1)
    .maybeSingle();

  if (existing) {
    const namedSomeoneNew =
      beneficiary.data.beneficiaryProfileId !== null &&
      beneficiary.data.beneficiaryProfileId !== existing.beneficiary_profile_id;

    const { error: beneficiaryError } = await supabase
      .from('impact_beneficiaries')
      .update({
        beneficiary_type: beneficiary.data.beneficiaryType,
        beneficiary_profile_id: beneficiary.data.beneficiaryProfileId,
        label: beneficiary.data.label,
        people_count: beneficiary.data.peopleCount,
        is_anonymous: beneficiary.data.isAnonymous,
        // The author may not touch consent for a person already named — a
        // database trigger enforces that — so this only ever sets the state
        // for a newly named person, whose answer starts as 'pending'.
        ...(namedSomeoneNew ? { consent_state: 'pending' as const } : {}),
      })
      .eq('id', existing.id);

    if (beneficiaryError) return formError('impact.errors.consentNotYours');
  }

  revalidatePath(localePath(locale, `/impact/${impactId.data}`));
  return formSuccess('impact.edit.saved');
}

/**
 * Publishing and unpublishing.
 *
 * `published_at` is stamped by the database, not sent from here, so the
 * timestamp on a public story is one nobody could choose.
 */
export async function setImpactStatusAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isSupabaseConfigured()) return NOT_CONFIGURED;
  const locale = localeFrom(form);

  const impactId = uuidSchema.safeParse(form.get('impactId'));
  const status = form.get('status');
  if (!impactId.success) return formError('impact.errors.saveFailed');
  if (status !== 'draft' && status !== 'published' && status !== 'archived') {
    return formError('impact.errors.saveFailed');
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from('impacts')
    .update({ status })
    .eq('id', impactId.data);

  // Publishing is exactly where the age floor applies, so this is the refusal
  // a new account is most likely to meet. It used to be swallowed entirely:
  // the update failed, nothing was said, and the redirect below made it look
  // as though publishing had worked.
  if (isAgeAttestationRefusal(error)) return ageNotConfirmedError();
  if (error) return formError('impact.errors.saveFailed');

  // Publishing is the moment a story stops being the author's alone, and the
  // only moment it becomes eligible for screening. A draft, a private story or
  // a community-only one is never sent anywhere — see src/lib/moderation/scope.
  if (status === 'published') {
    const { data: published } = await supabase
      .from('impacts')
      .select('title, story, visibility, status')
      .eq('id', impactId.data)
      .maybeSingle();

    if (published) {
      await screenAndQueue(
        { type: 'impact', id: impactId.data },
        {
          title: published.title,
          body: published.story,
          visibility: published.visibility,
          status: published.status,
        },
        'publication',
      );
    }
  }

  revalidatePath(localePath(locale, `/impact/${impactId.data}`));
  redirect(localePath(locale, `/impact/${impactId.data}`));
}

export async function deleteImpactAction(form: FormData): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const locale = localeFrom(form);

  const impactId = uuidSchema.safeParse(form.get('impactId'));
  if (!impactId.success) return;

  const supabase = await createClient();
  // Soft delete: the row stays so that audit events and impact chains keep
  // their referent, while every read policy already excludes `deleted_at`.
  await supabase
    .from('impacts')
    .update({ deleted_at: new Date().toISOString(), status: 'archived' })
    .eq('id', impactId.data);

  redirect(localePath(locale, '/impact'));
}

/**
 * Photo upload.
 *
 * Goes to the private bucket. Everyone who later sees the photo sees it
 * through a signed URL minted only after the database confirmed they can read
 * the parent story, so a picture cannot travel further than the words around
 * it.
 */
export async function addImpactMediaAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isSupabaseConfigured()) return NOT_CONFIGURED;
  const locale = localeFrom(form);

  const impactId = uuidSchema.safeParse(form.get('impactId'));
  if (!impactId.success) return formError('impact.errors.saveFailed');

  const file = form.get('photo');
  if (!(file instanceof File)) return formError('upload.errors.missingFile');

  const altText = mediaAltTextSchema.safeParse(form.get('altText') ?? '');
  if (!altText.success) return fromZodError(altText.error, 'impact.errors.saveFailed');

  const uploaded = await uploadUserAsset('impactMedia', file);
  if (!uploaded.ok) return formError(uploaded.error);

  const supabase = await createClient();
  const { count } = await supabase
    .from('impact_media')
    .select('id', { count: 'exact', head: true })
    .eq('impact_id', impactId.data);

  const { error } = await supabase.from('impact_media').insert({
    impact_id: impactId.data,
    storage_path: uploaded.path,
    mime_type: uploaded.mimeType,
    byte_size: uploaded.size,
    alt_text: altText.data,
    sort_order: count ?? 0,
  });

  if (error) return formError('impact.errors.saveFailed');

  revalidatePath(localePath(locale, `/impact/${impactId.data}/edit`));
  return formSuccess('impact.media.added');
}

export async function removeImpactMediaAction(form: FormData): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const locale = localeFrom(form);

  const mediaId = uuidSchema.safeParse(form.get('mediaId'));
  if (!mediaId.success) return;

  const supabase = await createClient();
  const { data: row } = await supabase
    .from('impact_media')
    .select('impact_id, storage_path')
    .eq('id', mediaId.data)
    .maybeSingle();

  if (!row) return;

  await supabase.from('impact_media').delete().eq('id', mediaId.data);
  // Best effort: an orphaned object costs storage, a failed delete must not
  // leave the row pointing at a photo the author asked to remove.
  await supabase.storage.from('impact-media').remove([row.storage_path]);

  revalidatePath(localePath(locale, `/impact/${row.impact_id}/edit`));
}

// ---------------------------------------------------------------------------
// Recognition
// ---------------------------------------------------------------------------

export async function createRecognitionAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isSupabaseConfigured()) return NOT_CONFIGURED;
  const locale = localeFrom(form);

  const parsed = recognitionSchema.safeParse({
    recipientProfileId: form.get('recipientProfileId'),
    impactId: form.get('impactId') ?? '',
    needId: form.get('needId') ?? '',
    message: form.get('message'),
    qualities: formValues(form, 'qualities'),
    visibility: form.get('visibility'),
  });

  if (!parsed.success) return fromZodError(parsed.error, 'recognition.errors.saveFailed');

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NOT_SIGNED_IN;

  if (parsed.data.recipientProfileId === user.id) {
    return formError('recognition.errors.noSelfRecognition');
  }

  const { error } = await supabase.from('recognitions').insert({
    author_id: user.id,
    recipient_profile_id: parsed.data.recipientProfileId,
    impact_id: parsed.data.impactId,
    need_id: parsed.data.needId,
    message: parsed.data.message,
    qualities: parsed.data.qualities,
    visibility: parsed.data.visibility,
    // Published as a record, but invisible to anyone else until the person it
    // names says yes. The read policy requires both.
    status: 'published',
    consent_state: 'pending',
  });

  if (error) return formError('recognition.errors.saveFailed');

  revalidatePath(localePath(locale, `/people/${parsed.data.recipientProfileId}`));
  return formSuccess('recognition.created');
}

/**
 * The recipient's decision about a recognition naming them.
 *
 * A database trigger stops the author from calling this on their own behalf,
 * and withdrawal takes it straight back out of view because the read policy
 * requires `granted`.
 */
export async function decideRecognitionConsentAction(form: FormData): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const locale = localeFrom(form);

  const recognitionId = uuidSchema.safeParse(form.get('recognitionId'));
  const decision = consentDecisionSchema.safeParse(form.get('decision'));
  if (!recognitionId.success || !decision.success) return;

  const supabase = await createClient();
  await supabase
    .from('recognitions')
    .update({ consent_state: decision.data })
    .eq('id', recognitionId.data);

  revalidatePath(localePath(locale, '/profile'));
}

/** The same decision, for being named as the beneficiary of a story. */
export async function decideBeneficiaryConsentAction(form: FormData): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const locale = localeFrom(form);

  const beneficiaryId = uuidSchema.safeParse(form.get('beneficiaryId'));
  const decision = consentDecisionSchema.safeParse(form.get('decision'));
  if (!beneficiaryId.success || !decision.success) return;

  const supabase = await createClient();
  await supabase
    .from('impact_beneficiaries')
    .update({ consent_state: decision.data })
    .eq('id', beneficiaryId.data);

  revalidatePath(localePath(locale, '/profile'));
}

// ---------------------------------------------------------------------------
// Confirmation
// ---------------------------------------------------------------------------

/**
 * Confirms a story.
 *
 * Everything that matters happens inside `confirm_impact()`: it checks that
 * the caller is a consenting named beneficiary or a moderator of the story's
 * community, refuses the author outright, and writes an audit event through a
 * trigger the caller cannot skip. This function is a form handler.
 */
export async function confirmImpactAction(form: FormData): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const locale = localeFrom(form);

  const parsed = confirmationSchema.safeParse({
    impactId: form.get('impactId'),
    state: form.get('state'),
  });
  if (!parsed.success) return;

  const supabase = await createClient();
  await supabase.rpc('confirm_impact', {
    p_impact_id: parsed.data.impactId,
    p_state: parsed.data.state as ImpactTrustState,
  });

  revalidatePath(localePath(locale, `/impact/${parsed.data.impactId}`));
}

export async function revokeConfirmationAction(form: FormData): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const locale = localeFrom(form);

  const impactId = uuidSchema.safeParse(form.get('impactId'));
  if (!impactId.success) return;

  const supabase = await createClient();
  await supabase.rpc('revoke_impact_confirmation', { p_impact_id: impactId.data });

  revalidatePath(localePath(locale, `/impact/${impactId.data}`));
}
