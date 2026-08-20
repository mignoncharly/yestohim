import 'server-only';

import { isSupabaseConfigured } from '@/lib/env';
import {
  decodeStringCursor,
  emptyPage,
  encodeCursor,
  toPage,
  type Page,
} from '@/lib/pagination';
import { createPrivateAssetUrl } from '@/lib/storage';
import { createClient } from '@/lib/supabase/server';
import type {
  BeneficiaryType,
  ConsentState,
  ContentStatus,
  ImpactCategorySlug,
  ImpactTrustState,
  RecognitionQuality,
  VisibilityLevel,
} from '@/lib/validation/enums';

/**
 * Impact Story reads.
 *
 * Every query runs as the caller, so Row Level Security decides what comes
 * back — a story the viewer may not see returns nothing, from the database,
 * not from a filter written here. That is the arrangement in which forgetting
 * a check is harmless rather than a disclosure.
 *
 * The one thing this layer must get right is media: the objects live in a
 * private bucket, and a signed URL is minted only for rows that already came
 * back through the policy. Media therefore cannot be more visible than the
 * story it belongs to.
 */

export interface ImpactBeneficiaryView {
  id: string;
  beneficiaryType: BeneficiaryType;
  /**
   * Null whenever the row is anonymous — and it is null because the database
   * cannot store it in that case, not because this function removed it.
   */
  beneficiaryProfileId: string | null;
  beneficiaryName: string | null;
  label: string | null;
  peopleCount: number | null;
  isAnonymous: boolean;
  consentState: ConsentState;
}

export interface ImpactMediaView {
  id: string;
  /** Short-lived signed URL, or null when signing failed. */
  url: string | null;
  altText: string | null;
}

export interface ImpactParticipantView {
  id: string;
  participantProfileId: string | null;
  participantName: string | null;
  label: string | null;
  consentState: ConsentState;
}

export interface ImpactSummary {
  id: string;
  authorId: string;
  authorName: string | null;
  authorAvatarPath: string | null;
  title: string;
  story: string;
  categorySlug: ImpactCategorySlug | null;
  secondaryCategorySlug: ImpactCategorySlug | null;
  communityId: string | null;
  happenedOn: string | null;
  city: string | null;
  region: string | null;
  countryCode: string | null;
  visibility: VisibilityLevel;
  trustState: ImpactTrustState;
  confirmationRequested: boolean;
  status: ContentStatus;
  publishedAt: string | null;
  createdAt: string;
}

export interface ImpactDetail extends ImpactSummary {
  beneficiaries: ImpactBeneficiaryView[];
  participants: ImpactParticipantView[];
  media: ImpactMediaView[];
  recognitions: RecognitionView[];
}

export interface RecognitionView {
  id: string;
  authorId: string;
  authorName: string | null;
  authorAvatarPath: string | null;
  recipientProfileId: string | null;
  recipientName: string | null;
  impactId: string | null;
  message: string;
  qualities: RecognitionQuality[];
  visibility: VisibilityLevel;
  consentState: ConsentState;
  status: ContentStatus;
  createdAt: string;
}

/**
 * One line, deliberately.
 *
 * postgrest-js derives the result type from the literal text of the select
 * string. Breaking it across lines with `+` widens the type to `string`, at
 * which point every field of the result becomes an error type and the only way
 * out is `any`. The same applies to every `.select()` in this file.
 */
const IMPACT_COLUMNS =
  'id, author_id, title, story, community_id, happened_on, city, region, country_code, visibility, trust_state, confirmation_requested, status, published_at, created_at, category:impact_categories!impacts_category_id_fkey(slug), secondary:impact_categories!impacts_secondary_category_id_fkey(slug), author:profiles!impacts_author_id_fkey(display_name, avatar_path)';

const RECOGNITION_COLUMNS =
  'id, author_id, recipient_profile_id, impact_id, message, qualities, visibility, consent_state, status, created_at, author:profiles!recognitions_author_id_fkey(display_name, avatar_path), recipient:profiles!recognitions_recipient_profile_id_fkey(display_name)';

type EmbeddedRecord<T> = T | T[] | null;

function one<T>(value: EmbeddedRecord<T>): T | null {
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

interface ImpactRowWithEmbeds {
  id: string;
  author_id: string;
  title: string;
  story: string;
  community_id: string | null;
  happened_on: string | null;
  city: string | null;
  region: string | null;
  country_code: string | null;
  visibility: VisibilityLevel;
  trust_state: ImpactTrustState;
  confirmation_requested: boolean;
  status: ContentStatus;
  published_at: string | null;
  created_at: string;
  category: EmbeddedRecord<{ slug: string }>;
  secondary: EmbeddedRecord<{ slug: string }>;
  author: EmbeddedRecord<{ display_name: string | null; avatar_path: string | null }>;
}

function toSummary(row: ImpactRowWithEmbeds): ImpactSummary {
  const author = one<{ display_name: string | null; avatar_path: string | null }>(row.author);
  return {
    id: row.id,
    authorId: row.author_id,
    authorName: author?.display_name ?? null,
    authorAvatarPath: author?.avatar_path ?? null,
    title: row.title,
    story: row.story,
    categorySlug: (one(row.category)?.slug as ImpactCategorySlug | undefined) ?? null,
    secondaryCategorySlug:
      (one(row.secondary)?.slug as ImpactCategorySlug | undefined) ?? null,
    communityId: row.community_id,
    happenedOn: row.happened_on,
    city: row.city,
    region: row.region,
    countryCode: row.country_code,
    visibility: row.visibility,
    trustState: row.trust_state,
    confirmationRequested: row.confirmation_requested,
    status: row.status,
    publishedAt: row.published_at,
    createdAt: row.created_at,
  };
}

/** Stories by one author, as far as the viewer is allowed to see them. */
export async function listImpactsByAuthor(
  authorId: string,
  { limit = 20 }: { limit?: number } = {},
): Promise<ImpactSummary[]> {
  const page = await listImpactsByAuthorPage(authorId, { limit });
  return page.items;
}

/**
 * One page of somebody's stories, cursored on the time they were written.
 *
 * The profile showed twenty and stopped. For a person who has been documenting
 * their work for a year, that is most of it unreachable on the one page that
 * exists to show it.
 */
export async function listImpactsByAuthorPage(
  authorId: string,
  { limit = 10, cursor }: { limit?: number; cursor?: string | null } = {},
): Promise<Page<ImpactSummary>> {
  if (!isSupabaseConfigured()) return emptyPage();

  const supabase = await createClient();
  let query = supabase
    .from('impacts')
    .select(IMPACT_COLUMNS)
    .eq('author_id', authorId)
    .is('deleted_at', null);

  const after = decodeStringCursor(cursor);
  if (after) query = query.lt('created_at', after);

  const { data } = await query.order('created_at', { ascending: false }).limit(limit + 1);

  return toPage((data ?? []).map(toSummary), limit, (impact) =>
    encodeCursor([impact.createdAt]),
  );
}

/** The public stream. Chronological for now; the ranked feed is Phase 5. */
export async function listPublishedImpacts({
  limit = 20,
}: { limit?: number } = {}): Promise<ImpactSummary[]> {
  if (!isSupabaseConfigured()) return [];

  const supabase = await createClient();
  const { data } = await supabase
    .from('impacts')
    .select(IMPACT_COLUMNS)
    .eq('status', 'published')
    .is('deleted_at', null)
    .order('published_at', { ascending: false })
    .limit(limit);

  return (data ?? []).map(toSummary);
}

/**
 * One story with everything attached to it.
 *
 * Returns null both when the story does not exist and when the viewer may not
 * see it. The two are deliberately indistinguishable: "this exists but is not
 * for you" is itself information about a story someone marked private.
 */
export async function getImpactDetail(impactId: string): Promise<ImpactDetail | null> {
  if (!isSupabaseConfigured()) return null;

  const supabase = await createClient();
  const { data } = await supabase
    .from('impacts')
    .select(IMPACT_COLUMNS)
    .eq('id', impactId)
    .is('deleted_at', null)
    .maybeSingle();

  if (!data) return null;

  const [beneficiaries, participants, media, recognitions] = await Promise.all([
    supabase
      .from('impact_beneficiaries')
      // Kept on one line on purpose: postgrest-js types the result from the
      // literal text of this string, and a `+` concatenation widens it to
      // `string`, which silently degrades every field to an error type.
      .select('id, beneficiary_type, beneficiary_profile_id, label, people_count, is_anonymous, consent_state, person:profiles(display_name)')
      .eq('impact_id', impactId),
    supabase
      .from('impact_participants')
      .select('id, participant_profile_id, label, consent_state, person:profiles(display_name)')
      .eq('impact_id', impactId),
    supabase
      .from('impact_media')
      .select('id, storage_path, alt_text')
      .eq('impact_id', impactId)
      .order('sort_order', { ascending: true }),
    supabase
      .from('recognitions')
      .select(RECOGNITION_COLUMNS)
      .eq('impact_id', impactId)
      .is('deleted_at', null)
      .order('created_at', { ascending: false }),
  ]);

  return {
    ...toSummary(data),
    beneficiaries: (beneficiaries.data ?? []).map((row) => ({
      id: row.id,
      beneficiaryType: row.beneficiary_type,
      beneficiaryProfileId: row.beneficiary_profile_id,
      // Only ever populated for a row that is not anonymous, because an
      // anonymous row has no profile to join to in the first place.
      beneficiaryName:
        one<{ display_name: string | null }>(
          (row as { person?: EmbeddedRecord<{ display_name: string | null }> }).person ?? null,
        )?.display_name ?? null,
      label: row.label,
      peopleCount: row.people_count,
      isAnonymous: row.is_anonymous,
      consentState: row.consent_state,
    })),
    participants: (participants.data ?? []).map((row) => ({
      id: row.id,
      participantProfileId: row.participant_profile_id,
      participantName:
        one<{ display_name: string | null }>(
          (row as { person?: EmbeddedRecord<{ display_name: string | null }> }).person ?? null,
        )?.display_name ?? null,
      label: row.label,
      consentState: row.consent_state,
    })),
    media: await signMedia(media.data ?? []),
    recognitions: (recognitions.data ?? []).map(toRecognition),
  };
}

/**
 * Turns storage paths into short-lived signed URLs.
 *
 * These rows only exist here because the policy on `impact_media` already let
 * them through, which means the viewer has passed `can_read_impact`. Signing
 * is the mechanism; the authorization happened in the database.
 */
async function signMedia(
  rows: readonly { id: string; storage_path: string; alt_text: string | null }[],
): Promise<ImpactMediaView[]> {
  return Promise.all(
    rows.map(async (row) => ({
      id: row.id,
      url: await createPrivateAssetUrl('impactMedia', row.storage_path, 300),
      altText: row.alt_text,
    })),
  );
}

interface RecognitionRowWithEmbeds {
  id: string;
  author_id: string;
  recipient_profile_id: string | null;
  impact_id: string | null;
  message: string;
  qualities: RecognitionQuality[] | null;
  visibility: VisibilityLevel;
  consent_state: ConsentState;
  status: ContentStatus;
  created_at: string;
  author: EmbeddedRecord<{ display_name: string | null; avatar_path: string | null }>;
  recipient: EmbeddedRecord<{ display_name: string | null }>;
}

function toRecognition(row: RecognitionRowWithEmbeds): RecognitionView {
  const author = one<{ display_name: string | null; avatar_path: string | null }>(row.author);
  return {
    id: row.id,
    authorId: row.author_id,
    authorName: author?.display_name ?? null,
    authorAvatarPath: author?.avatar_path ?? null,
    recipientProfileId: row.recipient_profile_id,
    recipientName: one<{ display_name: string | null }>(row.recipient)?.display_name ?? null,
    impactId: row.impact_id,
    message: row.message,
    qualities: row.qualities ?? [],
    visibility: row.visibility,
    consentState: row.consent_state,
    status: row.status,
    createdAt: row.created_at,
  };
}

/** Recognitions someone has received. Consent is enforced by the policy. */
export async function listRecognitionsFor(profileId: string): Promise<RecognitionView[]> {
  if (!isSupabaseConfigured()) return [];

  const supabase = await createClient();
  const { data } = await supabase
    .from('recognitions')
    .select(RECOGNITION_COLUMNS)
    .eq('recipient_profile_id', profileId)
    .is('deleted_at', null)
    .order('created_at', { ascending: false });

  return (data ?? []).map(toRecognition);
}

/**
 * Recognitions waiting for the current user's decision.
 *
 * Someone wrote something about them and nothing is visible until they say so.
 * This is the queue that makes that promise real rather than theoretical.
 */
export async function listPendingRecognitions(profileId: string): Promise<RecognitionView[]> {
  if (!isSupabaseConfigured()) return [];

  const supabase = await createClient();
  const { data } = await supabase
    .from('recognitions')
    .select(RECOGNITION_COLUMNS)
    .eq('recipient_profile_id', profileId)
    .eq('consent_state', 'pending')
    .is('deleted_at', null)
    .order('created_at', { ascending: false });

  return (data ?? []).map(toRecognition);
}

/** Beneficiary rows naming the current user that are still awaiting consent. */
export async function listPendingBeneficiaryConsents(profileId: string) {
  if (!isSupabaseConfigured()) return [];

  const supabase = await createClient();
  const { data } = await supabase
    .from('impact_beneficiaries')
    .select('id, impact_id, consent_state, impact:impacts(title, author_id)')
    .eq('beneficiary_profile_id', profileId)
    .eq('consent_state', 'pending');

  return (data ?? []).map((row) => ({
    id: row.id,
    impactId: row.impact_id,
    title:
      one<{ title: string; author_id: string }>(
        (row as { impact?: EmbeddedRecord<{ title: string; author_id: string }> }).impact ?? null,
      )?.title ?? '',
  }));
}

/**
 * Whether the viewer may assert a given trust state.
 *
 * Asks the database rather than reimplementing the rule, so the button is
 * shown exactly when the RPC would succeed. The RPC checks again regardless —
 * this only decides what to render.
 */
export async function mayConfirm(
  impactId: string,
  state: ImpactTrustState,
): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('may_confirm_impact', {
    p_impact_id: impactId,
    p_state: state,
  });

  return !error && data === true;
}
