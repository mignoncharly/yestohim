/**
 * Canonical product vocabulary.
 *
 * This module is the single source of truth for every closed set of values in
 * the product. It is mirrored 1:1 by PostgreSQL enums in
 * `supabase/migrations/*_enums.sql`; `tests/unit/enums.test.ts` guards the
 * mirror, and `docs/domain-vocabulary.md` explains the meaning of each value.
 *
 * Rules:
 *  - Values are stable, language-neutral snake_case identifiers.
 *  - Human-readable labels NEVER live here — they live in `src/locales/*.json`
 *    behind the translation keys derived below. No business taxonomy may be
 *    hardcoded in a single language anywhere in the codebase.
 *  - Adding a value requires a migration and a key in all three locales.
 */

import { z } from 'zod';

/** Supported interface + content languages. Ordered by product priority. */
export const LOCALES = ['de', 'fr', 'en'] as const;
export type Locale = (typeof LOCALES)[number];

/**
 * Visibility of a piece of content.
 *
 * All five are usable. `connections` was reserved for four phases with the
 * policies treating it as owner-only; Phase 21 built the graph and made it
 * real — see `CONNECTION_STATUSES` below and `docs/connections.md`.
 *
 * The audience for `connections` is the people the *author* has a mutual
 * acknowledgement with, and those are earned by a completed interaction rather
 * than requested. There is no following here and nothing counts them.
 */
export const VISIBILITY_LEVELS = ['public', 'community', 'connections', 'private'] as const;
export type VisibilityLevel = (typeof VISIBILITY_LEVELS)[number];

/**
 * The audiences a *community* can have.
 *
 * Deliberately not all five. `connections` is incoherent for a group that has
 * its own membership and outlives whoever created it — whose connections would
 * it be? — and `community` would mean "visible to its own members", which is
 * what `private` already says here.
 *
 * A check constraint on `communities` enforces the first exclusion, because a
 * dropdown is not where invariants live. This list is what the form offers.
 */
export const COMMUNITY_VISIBILITY_LEVELS = ['public', 'private'] as const satisfies readonly VisibilityLevel[];

/**
 * Where one person stands with another.
 *
 * Not a PostgreSQL enum, deliberately: it is a *derived* state — the answer to
 * a question about two people's history, computed by `connection_status()` —
 * and storing it would create a second place for it to be wrong.
 *
 *   `none`          nothing between you, and no control on screen
 *   `eligible`      you have been through something together; either may act
 *   `awaiting_them` you acknowledged; they have not
 *   `awaiting_you`  they acknowledged; you have not
 *   `connected`     both
 *
 * The five are mutually exclusive on purpose. A screen that reasoned about
 * "acknowledged" and "connected" as separate booleans would eventually render
 * both at once.
 */
export const CONNECTION_STATUSES = [
  'none',
  'eligible',
  'awaiting_them',
  'awaiting_you',
  'connected',
] as const;
export type ConnectionStatus = (typeof CONNECTION_STATUSES)[number];

/**
 * Whether the beneficiary of an Impact Story may be named.
 *
 * Deliberately orthogonal to {@link VISIBILITY_LEVELS}: a story can be public
 * while its beneficiary stays anonymous. Collapsing "anonymous beneficiary"
 * into the visibility enum would make it impossible to express that, which is
 * the exact case the product must protect (health, immigration, poverty,
 * children).
 */
export const BENEFICIARY_DISCLOSURE = ['named', 'anonymous', 'not_applicable'] as const;
export type BeneficiaryDisclosure = (typeof BENEFICIARY_DISCLOSURE)[number];

/** Who benefited from an action. */
export const BENEFICIARY_TYPES = [
  'individual',
  'family',
  'group',
  'organization',
  'community',
  'unknown',
] as const;
export type BeneficiaryType = (typeof BENEFICIARY_TYPES)[number];

/**
 * Trust state of an Impact Story.
 *
 * This is evidence, not a score. There is no ranking between people — only a
 * statement about who stood behind a particular action.
 */
export const IMPACT_TRUST_STATES = [
  'self_reported',
  'community_confirmed',
  'beneficiary_confirmed',
  'organization_confirmed',
] as const;
export type ImpactTrustState = (typeof IMPACT_TRUST_STATES)[number];

/** Publication lifecycle shared by user-authored content. */
export const CONTENT_STATUSES = ['draft', 'published', 'archived', 'removed'] as const;
export type ContentStatus = (typeof CONTENT_STATUSES)[number];

/** Lifecycle of a Need. Mirrors the core product loop. */
export const NEED_STATUSES = [
  'open',
  'in_progress',
  'resolved',
  'closed',
  'withdrawn',
] as const;
export type NeedStatus = (typeof NEED_STATUSES)[number];

/** Lifecycle of an Offer to Help. */
export const HELP_OFFER_STATUSES = [
  'offered',
  'accepted',
  'declined',
  'in_progress',
  'completed',
  'withdrawn',
  'cancelled',
] as const;
export type HelpOfferStatus = (typeof HELP_OFFER_STATUSES)[number];

/** How soon help is needed. Never used to rank people, only to sort work. */
export const NEED_URGENCIES = ['flexible', 'soon', 'urgent'] as const;
export type NeedUrgency = (typeof NEED_URGENCIES)[number];

/** Whether a Need concerns one person/household or a whole community. */
export const NEED_AUDIENCES = ['individual', 'community'] as const;
export type NeedAudience = (typeof NEED_AUDIENCES)[number];

/**
 * Reactions. These describe a consequence or an intention, never popularity.
 * `replicated` is the most important one — it is what makes good spread.
 */
export const REACTION_TYPES = [
  'helped_someone',
  'inspired_me',
  'want_to_help',
  'replicated',
] as const;
export type ReactionType = (typeof REACTION_TYPES)[number];

/** Human qualities a Recognition can point at. No stars, no averages, no 4.8/5. */
export const RECOGNITION_QUALITIES = [
  'helpfulness',
  'reliability',
  'kindness',
  'knowledge',
  'mentoring',
  'community_spirit',
] as const;
export type RecognitionQuality = (typeof RECOGNITION_QUALITIES)[number];

/**
 * Consent state for anything that puts a named person in front of others:
 * a recognition addressed to someone, a beneficiary link, an Invisible Hero
 * nomination (Phase 6). Nothing becomes public on `pending`.
 */
export const CONSENT_STATES = [
  'not_required',
  'pending',
  'granted',
  'withdrawn',
] as const;
export type ConsentState = (typeof CONSENT_STATES)[number];

/** Kinds of community the platform can represent. */
export const COMMUNITY_TYPES = [
  'local',
  'association',
  'parents',
  'cultural',
  'faith',
  'civic',
  'school',
  'university',
  'municipality',
] as const;
export type CommunityType = (typeof COMMUNITY_TYPES)[number];

/** Membership roles inside a community. */
export const COMMUNITY_ROLES = ['member', 'moderator', 'admin'] as const;
export type CommunityRole = (typeof COMMUNITY_ROLES)[number];

/** Membership lifecycle inside a community. */
export const MEMBERSHIP_STATES = ['pending', 'active', 'banned', 'left'] as const;
export type MembershipState = (typeof MEMBERSHIP_STATES)[number];

/** How a person can become a member. */
export const COMMUNITY_JOIN_POLICIES = ['open', 'request', 'invite'] as const;
export type CommunityJoinPolicy = (typeof COMMUNITY_JOIN_POLICIES)[number];

/** How one impact relates to an earlier one. Basis of the Impact Chain. */
export const IMPACT_RELATION_TYPES = ['replication', 'inspiration', 'continuation'] as const;
export type ImpactRelationType = (typeof IMPACT_RELATION_TYPES)[number];

/** A declared replication starts as an intent and becomes completed. */
export const REPLICATION_STATUSES = ['intent', 'completed', 'abandoned'] as const;
export type ReplicationStatus = (typeof REPLICATION_STATUSES)[number];

/** Why something was reported. */
export const REPORT_REASONS = [
  'spam',
  'harassment',
  'scam',
  'privacy_violation',
  'fake_impact',
  'hate_speech',
  'child_safety',
  'other',
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

/** Lifecycle of a report. */
export const REPORT_STATUSES = ['open', 'reviewing', 'resolved', 'dismissed'] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

/**
 * How a moderation case came to exist.
 *
 * `report` is a person saying "look at this". `automated` is the screener's
 * suspicion — including its own unavailability, because "we could not check
 * this" is a different fact from "this is fine". `proactive` is a moderator
 * opening a case with nobody having asked.
 *
 * This one is worth a note: it is the enum that was missing from this file for
 * three phases, and the missing mirror was what let the queue render
 * `staff.source.automated` as a MISSING_MESSAGE error to whoever was reviewing.
 * Nothing is a taxonomy just because a person sees it — it is a taxonomy
 * because the database has a closed set of values for it.
 */
export const MODERATION_SOURCES = ['report', 'automated', 'proactive'] as const;
export type ModerationSource = (typeof MODERATION_SOURCES)[number];

/**
 * How often email goes out, as opposed to whether.
 *
 * Phase 8's preferences were a channel per type and said nothing about rate,
 * so email meant one message per event. For anybody this product is actually
 * working for — somebody whose request got six offers — that is the reason
 * they turn email off, and then miss the one that mattered.
 *
 * Three values, not a slider. `immediate` for the things worth interrupting
 * somebody about, `daily` for a single digest at a predictable hour, and `off`
 * as a way to stop mail without losing in-app notifications and without
 * hunting through a grid.
 */
export const EMAIL_FREQUENCIES = ['immediate', 'daily', 'off'] as const;
export type EmailFrequency = (typeof EMAIL_FREQUENCIES)[number];

/** Platform staff. Two levels, and neither is a product-visible role. */
export const STAFF_ROLES = ['moderator', 'admin'] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

/** Generic lifecycle for accounts and long-lived records. */
export const ENTITY_STATUSES = ['active', 'suspended', 'deactivated'] as const;
export type EntityStatus = (typeof ENTITY_STATUSES)[number];

/**
 * Domain entities that can be referenced from generic tables
 * (notifications, reports, audit logs).
 *
 * Six of the eight are reportable, and `REPORTABLE_ENTITY_TYPES` is that list.
 * The other two were decided in Phase 21 rather than left ambiguous:
 *
 *   * `comment` is vestigial. This product has no comments — conversations are
 *     `need_messages`, scoped to one offer between two people and deliberately
 *     never machine-read. Nothing writes it.
 *   * `community_member` is not a reportable thing. A membership is not
 *     content; a person is, and `profile` covers that.
 *
 * Neither is removed: PostgreSQL cannot drop an enum member without rewriting
 * the type and every column using it, and that risk on a live database is out
 * of proportion to two unused labels. `file_report` refuses them instead, so
 * nothing accepts something it cannot act on.
 */
export const ENTITY_TYPES = [
  'profile',
  'impact',
  'recognition',
  'need',
  'help_offer',
  'community',
  'community_member',
  'comment',
] as const;
export type EntityType = (typeof ENTITY_TYPES)[number];

/** The six a person can report and a moderator can be shown. */
export const REPORTABLE_ENTITY_TYPES = [
  'impact',
  'need',
  'recognition',
  'profile',
  'community',
  'help_offer',
] as const satisfies readonly EntityType[];

// ---------------------------------------------------------------------------
// Zod schemas — derived, never duplicated.
// ---------------------------------------------------------------------------

export const localeSchema = z.enum(LOCALES);
export const visibilityLevelSchema = z.enum(VISIBILITY_LEVELS);
export const connectionStatusSchema = z.enum(CONNECTION_STATUSES);
export const beneficiaryDisclosureSchema = z.enum(BENEFICIARY_DISCLOSURE);
export const beneficiaryTypeSchema = z.enum(BENEFICIARY_TYPES);
export const impactTrustStateSchema = z.enum(IMPACT_TRUST_STATES);
export const contentStatusSchema = z.enum(CONTENT_STATUSES);
export const needStatusSchema = z.enum(NEED_STATUSES);
export const helpOfferStatusSchema = z.enum(HELP_OFFER_STATUSES);
export const needUrgencySchema = z.enum(NEED_URGENCIES);
export const needAudienceSchema = z.enum(NEED_AUDIENCES);
export const reactionTypeSchema = z.enum(REACTION_TYPES);
export const recognitionQualitySchema = z.enum(RECOGNITION_QUALITIES);
export const consentStateSchema = z.enum(CONSENT_STATES);
export const communityTypeSchema = z.enum(COMMUNITY_TYPES);
export const communityRoleSchema = z.enum(COMMUNITY_ROLES);
export const membershipStateSchema = z.enum(MEMBERSHIP_STATES);
export const communityJoinPolicySchema = z.enum(COMMUNITY_JOIN_POLICIES);
export const impactRelationTypeSchema = z.enum(IMPACT_RELATION_TYPES);
export const replicationStatusSchema = z.enum(REPLICATION_STATUSES);
export const reportReasonSchema = z.enum(REPORT_REASONS);
export const reportStatusSchema = z.enum(REPORT_STATUSES);
export const moderationSourceSchema = z.enum(MODERATION_SOURCES);
export const staffRoleSchema = z.enum(STAFF_ROLES);
export const emailFrequencySchema = z.enum(EMAIL_FREQUENCIES);
export const entityStatusSchema = z.enum(ENTITY_STATUSES);
export const entityTypeSchema = z.enum(ENTITY_TYPES);

// ---------------------------------------------------------------------------
// Translation-key helpers.
//
// Every enum value renders through a key so that no taxonomy is ever written in
// one language. `tests/unit/i18n.test.ts` asserts that each key below exists in
// de, fr and en.
// ---------------------------------------------------------------------------

export const TAXONOMY_NAMESPACES = {
  visibility: 'taxonomy.visibility',
  beneficiaryDisclosure: 'taxonomy.beneficiaryDisclosure',
  beneficiaryType: 'taxonomy.beneficiaryType',
  impactTrustState: 'taxonomy.impactTrustState',
  needStatus: 'taxonomy.needStatus',
  helpOfferStatus: 'taxonomy.helpOfferStatus',
  needUrgency: 'taxonomy.needUrgency',
  needAudience: 'taxonomy.needAudience',
  reactionType: 'taxonomy.reactionType',
  recognitionQuality: 'taxonomy.recognitionQuality',
  consentState: 'taxonomy.consentState',
  communityType: 'taxonomy.communityType',
  communityRole: 'taxonomy.communityRole',
  contributionMode: 'taxonomy.contributionMode',
  reportReason: 'taxonomy.reportReason',
  impactCategory: 'taxonomy.impactCategory',
  // The one namespace that does not live under `taxonomy.`, because the copy
  // belongs to the moderation queue and is read by nobody else. It is listed
  // here anyway: what makes a closed set belong in this table is that the
  // database constrains it and a human reads it, not where the key happens to
  // sit. Leaving it out is what produced `MISSING_MESSAGE: staff.source.automated`.
  moderationSource: 'staff.source',
  emailFrequency: 'notifications.frequency',
  connectionStatus: 'connections.status',
} as const;

export type TaxonomyNamespace = keyof typeof TAXONOMY_NAMESPACES;

/** Builds the translation key for one value of a taxonomy. */
export function taxonomyKey(namespace: TaxonomyNamespace, value: string): string {
  return `${TAXONOMY_NAMESPACES[namespace]}.${value}`;
}

/**
 * Impact categories.
 *
 * The authoritative list lives in the `impact_categories` table (it is
 * queryable, orderable and can be extended without a deployment). This constant
 * is the seed set and keeps the translation keys type-safe.
 */
export const IMPACT_CATEGORY_SLUGS = [
  'education',
  'community',
  'environment',
  'mentoring',
  'family',
  'elderly',
  'children',
  'integration',
  'faith_community',
  'health',
  'knowledge',
  'digital_inclusion',
  'open_knowledge',
  'local_life',
] as const;
export type ImpactCategorySlug = (typeof IMPACT_CATEGORY_SLUGS)[number];

/**
 * Ways a person is willing to contribute (Phase 2 onboarding step 2).
 * Part of the frozen vocabulary so the onboarding does not invent its own.
 */
export const CONTRIBUTION_MODES = [
  'give_time',
  'share_knowledge',
  'mentor',
  'donate_things',
  'organize',
  'volunteer',
  'support_locally',
] as const;
export type ContributionMode = (typeof CONTRIBUTION_MODES)[number];

export const impactCategorySlugSchema = z.enum(IMPACT_CATEGORY_SLUGS);
export const contributionModeSchema = z.enum(CONTRIBUTION_MODES);
