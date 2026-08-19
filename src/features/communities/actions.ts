'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { isSupabaseConfigured } from '@/lib/env';
import { getPathname } from '@/lib/i18n/navigation';
import { routing } from '@/lib/i18n/routing';
import { createClient } from '@/lib/supabase/server';
import { formError, formSuccess, fromZodError, type FormState } from '@/lib/forms/state';
import { localeParamSchema, uuidSchema } from '@/lib/validation/common';
import type { Locale } from '@/lib/validation/enums';
import { formValues } from '@/lib/validation/profile';
import {
  communityMembershipSchema,
  communitySchema,
  heroNominationSchema,
  slugify,
} from '@/lib/validation/community';

function localeFrom(form: FormData): Locale {
  const parsed = localeParamSchema.safeParse(form.get('locale'));
  return parsed.success ? parsed.data : routing.defaultLocale;
}

function localePath(locale: Locale, href: string): string {
  return getPathname({ href, locale });
}

const NOT_CONFIGURED = formError('auth.errors.notConfigured');
const NOT_SIGNED_IN = formError('auth.errors.notAuthenticated');

/**
 * Founding a community.
 *
 * A trigger makes the creator an admin of it, so this does not have to — and
 * more importantly, cannot forget to. A community whose founder is not a
 * member is one nobody can moderate.
 */
export async function createCommunityAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isSupabaseConfigured()) return NOT_CONFIGURED;
  const locale = localeFrom(form);

  const rawSlug = String(form.get('slug') ?? '').trim();
  const name = String(form.get('name') ?? '');

  const parsed = communitySchema.safeParse({
    name,
    // Derived when left blank: asking somebody starting a parents' group to
    // think about URLs is asking the wrong question at the wrong moment.
    slug: rawSlug || slugify(name),
    description: form.get('description') ?? '',
    communityType: form.get('communityType'),
    city: form.get('city') ?? '',
    region: form.get('region') ?? '',
    countryCode: form.get('countryCode') ?? '',
    visibility: form.get('visibility'),
    joinPolicy: form.get('joinPolicy'),
  });

  if (!parsed.success) return fromZodError(parsed.error, 'community.errors.saveFailed');

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NOT_SIGNED_IN;

  const { data: created, error } = await supabase
    .from('communities')
    .insert({
      slug: parsed.data.slug,
      name: parsed.data.name,
      description: parsed.data.description,
      community_type: parsed.data.communityType,
      city: parsed.data.city,
      region: parsed.data.region,
      country_code: parsed.data.countryCode,
      visibility: parsed.data.visibility,
      join_policy: parsed.data.joinPolicy,
      created_by: user.id,
    })
    .select('slug')
    .single();

  if (error || !created) {
    return formError(
      error?.code === '23505' ? 'community.errors.slugTaken' : 'community.errors.saveFailed',
    );
  }

  redirect(localePath(locale, `/communities/${created.slug}`));
}

/**
 * Asking to join.
 *
 * The state is not chosen here: the insert policy compares it against the
 * community's own join policy, so an open community admits directly and a
 * request-based one can only ever produce a pending row. Sending the wrong
 * state is refused rather than quietly corrected.
 */
export async function joinCommunityAction(form: FormData): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const locale = localeFrom(form);

  const communityId = uuidSchema.safeParse(form.get('communityId'));
  const slug = String(form.get('slug') ?? '');
  if (!communityId.success) return;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  const { data: community } = await supabase
    .from('communities')
    .select('join_policy')
    .eq('id', communityId.data)
    .maybeSingle();

  if (!community || community.join_policy === 'invite') return;

  await supabase.from('community_members').insert({
    community_id: communityId.data,
    profile_id: user.id,
    role: 'member',
    state: community.join_policy === 'open' ? 'active' : 'pending',
  });

  revalidatePath(localePath(locale, `/communities/${slug}`));
}

export async function leaveCommunityAction(form: FormData): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const locale = localeFrom(form);

  const communityId = uuidSchema.safeParse(form.get('communityId'));
  const slug = String(form.get('slug') ?? '');
  if (!communityId.success) return;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  // Leaving is a state change, not a delete: the membership history is what
  // "shares a community with" was true of at the time.
  await supabase
    .from('community_members')
    .update({ state: 'left' })
    .eq('community_id', communityId.data)
    .eq('profile_id', user.id);

  revalidatePath(localePath(locale, `/communities/${slug}`));
}

/**
 * Moderation.
 *
 * Every branch is checked again by the database: the column guard refuses a
 * role change from anyone who is not a moderator, and refuses demoting the
 * last administrator whoever asks.
 */
export async function moderateMembershipAction(form: FormData): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const locale = localeFrom(form);
  const slug = String(form.get('slug') ?? '');

  const parsed = communityMembershipSchema.safeParse({
    communityId: form.get('communityId'),
    profileId: form.get('profileId'),
    action: form.get('action'),
  });
  if (!parsed.success) return;

  const supabase = await createClient();
  const patch = {
    approve: { state: 'active' as const },
    remove: { state: 'banned' as const },
    promote: { role: 'moderator' as const },
    demote: { role: 'member' as const },
  }[parsed.data.action];

  await supabase
    .from('community_members')
    .update(patch)
    .eq('community_id', parsed.data.communityId)
    .eq('profile_id', parsed.data.profileId);

  revalidatePath(localePath(locale, `/communities/${slug}`));
}

/**
 * "Someone deserves recognition" — for a person who is not here.
 *
 * Writes two rows and publishes nothing. The recognition has no recipient, so
 * the Phase 1 read policy hides it from everyone but its author; the
 * nomination holds the name and address, readable by nobody else at all.
 *
 * Neither a profile nor an invitation-shaped account is created. The person
 * exists in this system only as an address to write to, and only until the
 * nomination expires.
 */
export async function nominateHeroAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isSupabaseConfigured()) return NOT_CONFIGURED;
  const locale = localeFrom(form);

  const parsed = heroNominationSchema.safeParse({
    nomineeName: form.get('nomineeName'),
    nomineeEmail: form.get('nomineeEmail'),
    message: form.get('message'),
    qualities: formValues(form, 'qualities'),
    visibility: 'public',
  });

  if (!parsed.success) return fromZodError(parsed.error, 'community.errors.nominateFailed');

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NOT_SIGNED_IN;

  if (parsed.data.nomineeEmail === user.email?.toLowerCase()) {
    return formError('community.errors.noSelfNomination');
  }

  const { data: recognition, error: recognitionError } = await supabase
    .from('recognitions')
    .insert({
      author_id: user.id,
      // Null on purpose: there is nobody to address it to yet, and that is
      // exactly what keeps it invisible.
      recipient_profile_id: null,
      message: parsed.data.message,
      qualities: parsed.data.qualities as never,
      visibility: 'public',
      status: 'published',
      consent_state: 'pending',
    })
    .select('id')
    .single();

  if (recognitionError || !recognition) return formError('community.errors.nominateFailed');

  const { error } = await supabase.from('hero_nominations').insert({
    recognition_id: recognition.id,
    nominated_by: user.id,
    nominee_name: parsed.data.nomineeName,
    nominee_email: parsed.data.nomineeEmail,
  });

  if (error) {
    // Roll the recognition back rather than leaving an orphan the author can
    // see and nobody can ever claim.
    await supabase.from('recognitions').delete().eq('id', recognition.id);
    return formError(
      error.code === '23505'
        ? 'community.errors.alreadyNominated'
        : 'community.errors.nominateFailed',
    );
  }

  revalidatePath(localePath(locale, '/profile'));
  return formSuccess('community.nominate.sent');
}

export async function withdrawNominationAction(form: FormData): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const locale = localeFrom(form);

  const nominationId = uuidSchema.safeParse(form.get('nominationId'));
  if (!nominationId.success) return;

  const supabase = await createClient();
  // The recognition cascades with it: withdrawing a nomination should not
  // leave the words behind.
  const { data: row } = await supabase
    .from('hero_nominations')
    .select('recognition_id')
    .eq('id', nominationId.data)
    .maybeSingle();

  await supabase.from('hero_nominations').delete().eq('id', nominationId.data);
  if (row) await supabase.from('recognitions').delete().eq('id', row.recognition_id);

  revalidatePath(localePath(locale, '/profile'));
}

/**
 * Links any nomination written for this person's address to their account.
 *
 * Linking is not consenting: the recognition arrives in their consent queue
 * exactly like any other, still invisible to everyone, and theirs to refuse.
 */
export async function claimNominationsAction(form: FormData): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const locale = localeFrom(form);

  const supabase = await createClient();
  await supabase.rpc('claim_hero_nominations');

  revalidatePath(localePath(locale, '/profile'));
}
