import 'server-only';

import { isSupabaseConfigured } from '@/lib/env';
import { createClient } from '@/lib/supabase/server';
import { decodeStringCursor, emptyPage, encodeCursor, toPage, type Page } from '@/lib/pagination';
import type { ResolvedNeedFilters } from '@/lib/validation/filters';
import type {
  HelpOfferStatus,
  ImpactCategorySlug,
  NeedAudience,
  NeedStatus,
  NeedUrgency,
  VisibilityLevel,
} from '@/lib/validation/enums';

/**
 * Need reads.
 *
 * **Every read of a Need goes through `needs_public`.** That view masks
 * `author_id` when the Need is anonymous, and it is the only reason anonymity
 * survives contact with the API: the base table still carries the column, so a
 * query written against `needs` would hand the requester's profile id to
 * anyone who can see the request. The owner's own editing path is the single
 * exception, and it is named as such below.
 *
 * The same applies to the conversation: `need_messages_public` masks the
 * requester's id on their own messages, because otherwise a helper identifies
 * them from the first reply and the anonymity on the Need becomes decoration.
 */

export interface NeedSummary {
  id: string;
  /** Null when the Need is anonymous. Not omitted — genuinely absent. */
  authorId: string | null;
  authorName: string | null;
  authorAvatarPath: string | null;
  title: string;
  description: string;
  categorySlug: ImpactCategorySlug | null;
  communityId: string | null;
  audience: NeedAudience;
  urgency: NeedUrgency;
  isRemote: boolean;
  city: string | null;
  region: string | null;
  countryCode: string | null;
  languageCodes: string[];
  visibility: VisibilityLevel;
  isAnonymous: boolean;
  status: NeedStatus;
  resolvedImpactId: string | null;
  createdAt: string;
}

export interface HelpOfferView {
  id: string;
  needId: string;
  helperId: string;
  helperName: string | null;
  helperAvatarPath: string | null;
  message: string | null;
  status: HelpOfferStatus;
  acceptedAt: string | null;
  completedAt: string | null;
  createdAt: string;
}

export interface NeedMessageView {
  id: string;
  /** Null for the requester of an anonymous Need. */
  authorId: string | null;
  fromRequester: boolean;
  body: string;
  createdAt: string;
}

export interface NeedDetail extends NeedSummary {
  offers: HelpOfferView[];
  /** The viewer's own offer, if they made one. */
  myOffer: HelpOfferView | null;
}

// Single literals: postgrest-js types the result from the text of the string,
// and a `+` concatenation widens it to `string`.
const NEED_COLUMNS =
  'id, author_id, title, description, category_id, community_id, audience, urgency, is_remote, city, region, country_code, language_codes, visibility, is_anonymous, status, resolved_impact_id, created_at';
const OFFER_COLUMNS =
  'id, need_id, helper_id, message, status, accepted_at, completed_at, created_at, helper:profiles!help_offers_helper_id_fkey(display_name, avatar_path)';

type Row = Record<string, unknown>;

function toSummary(row: Row, categorySlug: ImpactCategorySlug | null): NeedSummary {
  return {
    id: row.id as string,
    authorId: (row.author_id as string | null) ?? null,
    authorName: null,
    authorAvatarPath: null,
    title: row.title as string,
    description: row.description as string,
    categorySlug,
    communityId: (row.community_id as string | null) ?? null,
    audience: row.audience as NeedAudience,
    urgency: row.urgency as NeedUrgency,
    isRemote: row.is_remote as boolean,
    city: (row.city as string | null) ?? null,
    region: (row.region as string | null) ?? null,
    countryCode: (row.country_code as string | null) ?? null,
    languageCodes: (row.language_codes as string[] | null) ?? [],
    visibility: row.visibility as VisibilityLevel,
    isAnonymous: row.is_anonymous as boolean,
    status: row.status as NeedStatus,
    resolvedImpactId: (row.resolved_impact_id as string | null) ?? null,
    createdAt: row.created_at as string,
  };
}

/**
 * Resolves category ids to slugs.
 *
 * `needs_public` is a view, so PostgREST cannot embed through it — the
 * relationship metadata belongs to the base table. One extra lookup keeps the
 * masking guarantee, which is the trade worth making.
 */
async function categorySlugs(
  supabase: Awaited<ReturnType<typeof createClient>>,
  ids: readonly (string | null)[],
): Promise<Map<string, ImpactCategorySlug>> {
  const wanted = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (wanted.length === 0) return new Map();

  const { data } = await supabase.from('impact_categories').select('id, slug').in('id', wanted);
  return new Map((data ?? []).map((row) => [row.id, row.slug as ImpactCategorySlug]));
}

/** Attaches display names, but only for Needs that are not anonymous. */
async function withAuthors(
  supabase: Awaited<ReturnType<typeof createClient>>,
  needs: NeedSummary[],
): Promise<NeedSummary[]> {
  const ids = [...new Set(needs.map((n) => n.authorId).filter((id): id is string => Boolean(id)))];
  if (ids.length === 0) return needs;

  const { data } = await supabase
    .from('profiles')
    .select('id, display_name, avatar_path')
    .in('id', ids);

  const byId = new Map((data ?? []).map((row) => [row.id, row]));
  return needs.map((need) => {
    const profile = need.authorId ? byId.get(need.authorId) : undefined;
    return {
      ...need,
      authorName: profile?.display_name ?? null,
      authorAvatarPath: profile?.avatar_path ?? null,
    };
  });
}

/**
 * Open requests, filtered and paginated.
 *
 * The form has collected category, place, language, urgency and remote since
 * Phase 4 and the list offered no way to filter by any of them; past the first
 * thirty rows there was nothing at all.
 *
 * The filters are applied in the query rather than in JavaScript, which is not
 * only about speed: filtering a page after fetching it would return fewer than
 * `limit` rows and make "is there more" unanswerable. The cursor is
 * `created_at`, which is the sort key — with the id as a tiebreak, because two
 * requests written in the same microsecond would otherwise hide each other.
 *
 * `category` arrives as a slug and is resolved to an id here, so a category
 * key never reaches the browser.
 */
export async function listOpenNeedsPage({
  limit = 20,
  filters = {},
}: {
  limit?: number;
  filters?: ResolvedNeedFilters;
} = {}): Promise<Page<NeedSummary>> {
  if (!isSupabaseConfigured()) return emptyPage();

  const supabase = await createClient();

  let categoryId: string | null = null;
  if (filters.category) {
    const { data } = await supabase
      .from('impact_categories')
      .select('id')
      .eq('slug', filters.category)
      .maybeSingle();
    // A slug that resolves to nothing must narrow to nothing rather than being
    // silently ignored, which would show an unfiltered list under a filter
    // chip that says otherwise.
    if (!data) return emptyPage();
    categoryId = data.id;
  }

  let query = supabase
    .from('needs_public')
    .select(NEED_COLUMNS)
    .in('status', ['open', 'in_progress']);

  if (categoryId) query = query.eq('category_id', categoryId);
  if (filters.city) query = query.ilike('city', filters.city);
  if (filters.region) query = query.ilike('region', filters.region);
  if (filters.language) query = query.contains('language_codes', [filters.language]);
  if (filters.urgency) query = query.eq('urgency', filters.urgency);
  if (filters.remote !== undefined) query = query.eq('is_remote', filters.remote);

  const after = decodeStringCursor(filters.cursor);
  if (after) query = query.lt('created_at', after);

  const { data } = await query
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(limit + 1);

  const rows = (data ?? []) as Row[];
  const slugs = await categorySlugs(supabase, rows.map((r) => r.category_id as string | null));
  const needs = rows.map((row) => toSummary(row, slugs.get(row.category_id as string) ?? null));
  const page = toPage(needs, limit, (need) => encodeCursor([need.createdAt]));

  return { items: await withAuthors(supabase, page.items), nextCursor: page.nextCursor };
}

/** The viewer's own requests, in every state including withdrawn. */
export async function listNeedsByAuthor(authorId: string): Promise<NeedSummary[]> {
  if (!isSupabaseConfigured()) return [];

  const supabase = await createClient();
  const { data } = await supabase
    .from('needs_public')
    .select(NEED_COLUMNS)
    .eq('author_id', authorId)
    .order('created_at', { ascending: false });

  const rows = (data ?? []) as Row[];
  const slugs = await categorySlugs(supabase, rows.map((r) => r.category_id as string | null));
  return rows.map((row) => toSummary(row, slugs.get(row.category_id as string) ?? null));
}

export async function getNeedDetail(
  needId: string,
  viewerId: string | null,
): Promise<NeedDetail | null> {
  if (!isSupabaseConfigured()) return null;

  const supabase = await createClient();
  const { data } = await supabase
    .from('needs_public')
    .select(NEED_COLUMNS)
    .eq('id', needId)
    .maybeSingle();

  if (!data) return null;

  const row = data as Row;
  const slugs = await categorySlugs(supabase, [row.category_id as string | null]);
  const [summary] = await withAuthors(supabase, [
    toSummary(row, slugs.get(row.category_id as string) ?? null),
  ]);

  // The policy on help_offers already limits this to the requester and each
  // helper's own row, so what comes back is exactly what the viewer may see.
  const { data: offerRows } = await supabase
    .from('help_offers')
    .select(OFFER_COLUMNS)
    .eq('need_id', needId)
    .order('created_at', { ascending: true });

  const offers: HelpOfferView[] = (offerRows ?? []).map((offer) => {
    const helper = Array.isArray(offer.helper) ? offer.helper[0] : offer.helper;
    return {
      id: offer.id,
      needId: offer.need_id,
      helperId: offer.helper_id,
      helperName: helper?.display_name ?? null,
      helperAvatarPath: helper?.avatar_path ?? null,
      message: offer.message,
      status: offer.status,
      acceptedAt: offer.accepted_at,
      completedAt: offer.completed_at,
      createdAt: offer.created_at,
    };
  });

  return {
    ...(summary as NeedSummary),
    offers,
    myOffer: offers.find((offer) => offer.helperId === viewerId) ?? null,
  };
}

/**
 * The Need as its own author edits it.
 *
 * The only query in this module that touches the base table, because the owner
 * is the one person for whom nothing is masked. Restricted to their own row so
 * the exception cannot be widened by accident.
 */
export async function getOwnNeedForEditing(
  needId: string,
  authorId: string,
): Promise<NeedSummary | null> {
  if (!isSupabaseConfigured()) return null;

  const supabase = await createClient();
  const { data } = await supabase
    .from('needs')
    .select(NEED_COLUMNS)
    .eq('id', needId)
    .eq('author_id', authorId)
    .is('deleted_at', null)
    .maybeSingle();

  if (!data) return null;

  const row = data as Row;
  const slugs = await categorySlugs(supabase, [row.category_id as string | null]);
  return toSummary(row, slugs.get(row.category_id as string) ?? null);
}

/** One conversation, read through the masking view. */
export async function listConversation(helpOfferId: string): Promise<NeedMessageView[]> {
  if (!isSupabaseConfigured()) return [];

  const supabase = await createClient();
  const { data } = await supabase
    .from('need_messages_public')
    .select('id, author_id, from_requester, body, created_at')
    .eq('help_offer_id', helpOfferId)
    .order('created_at', { ascending: true });

  return (data ?? []).map((row) => ({
    id: row.id,
    authorId: row.author_id,
    fromRequester: row.from_requester,
    body: row.body,
    createdAt: row.created_at,
  }));
}

/** Offers the viewer has made, for their own "help I offered" list. */
export async function listOffersByHelper(helperId: string): Promise<HelpOfferView[]> {
  if (!isSupabaseConfigured()) return [];

  const supabase = await createClient();
  const { data } = await supabase
    .from('help_offers')
    .select(OFFER_COLUMNS)
    .eq('helper_id', helperId)
    .order('created_at', { ascending: false });

  return (data ?? []).map((offer) => {
    const helper = Array.isArray(offer.helper) ? offer.helper[0] : offer.helper;
    return {
      id: offer.id,
      needId: offer.need_id,
      helperId: offer.helper_id,
      helperName: helper?.display_name ?? null,
      helperAvatarPath: helper?.avatar_path ?? null,
      message: offer.message,
      status: offer.status,
      acceptedAt: offer.accepted_at,
      completedAt: offer.completed_at,
      createdAt: offer.created_at,
    };
  });
}
