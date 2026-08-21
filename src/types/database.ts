/**
 * Database types.
 *
 * Hand-maintained mirror of `supabase/migrations/*`. Once a Supabase project is
 * linked, `npm run db:types` regenerates this file from the live schema and
 * should be preferred — the hand-written version exists so that the repository
 * type-checks and tests run before any project is provisioned.
 *
 * Enum members are imported from the single source of truth in
 * `@/lib/validation/enums` rather than restated, so a drift between the
 * application vocabulary and the database types is a compile error.
 */

import type {
  BeneficiaryDisclosure,
  BeneficiaryType,
  CommunityJoinPolicy,
  CommunityRole,
  CommunityType,
  ConsentState,
  ConnectionStatus,
  ContributionMode,
  ContentStatus,
  EmailFrequency,
  EntityStatus,
  EntityType,
  HelpOfferStatus,
  ImpactRelationType,
  ImpactTrustState,
  Locale,
  MembershipState,
  ModerationSource,
  NeedAudience,
  NeedStatus,
  NeedUrgency,
  ReactionType,
  RecognitionQuality,
  ReplicationStatus,
  ReportReason,
  ReportStatus,
  StaffRole,
  VisibilityLevel,
} from '@/lib/validation/enums';

export type Json = string | number | boolean | null | { [key: string]: Json } | Json[];

/**
 * Rows are type aliases, never interfaces.
 *
 * PostgREST constrains every row to `Record<string, unknown>`, and an
 * interface has no implicit index signature, so it fails that constraint —
 * quietly. The failure does not surface where the type is declared; it
 * surfaces as `never` at every `.insert()` and `.select()` call site in the
 * application. Keep these as `type`.
 */
type Timestamps = {
  created_at: string;
  updated_at: string;
};

export type ProfileRow = Timestamps & {
  id: string;
  /**
   * When the person attested to meeting the minimum age. Deliberately not a
   * date of birth: the product needs the answer, not a lifelong identifier.
   */
  age_confirmed_at: string | null;
  age_floor: number;
  display_name: string | null;
  mission: string | null;
  avatar_path: string | null;
  city: string | null;
  region: string | null;
  country_code: string | null;
  preferred_locale: Locale;
  visibility: VisibilityLevel;
  status: EntityStatus;
  is_discoverable: boolean;
  /** Phase 11. Opt-out from being shown Needs they might be able to help with. */
  matching_enabled: boolean;
  onboarding_completed_at: string | null;
  deleted_at: string | null;
};

export type ImpactCategoryRow = Timestamps & {
  id: string;
  slug: string;
  sort_order: number;
  is_active: boolean;
};

export type CommunityRow = Timestamps & {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  community_type: CommunityType;
  city: string | null;
  region: string | null;
  country_code: string | null;
  visibility: VisibilityLevel;
  join_policy: CommunityJoinPolicy;
  created_by: string | null;
  status: EntityStatus;
  deleted_at: string | null;
};

export type CommunityMemberRow = Timestamps & {
  id: string;
  community_id: string;
  profile_id: string;
  role: CommunityRole;
  state: MembershipState;
  joined_at: string | null;
};

export type ImpactRow = Timestamps & {
  id: string;
  author_id: string;
  title: string;
  story: string;
  category_id: string | null;
  secondary_category_id: string | null;
  community_id: string | null;
  happened_on: string | null;
  city: string | null;
  region: string | null;
  country_code: string | null;
  visibility: VisibilityLevel;
  beneficiary_disclosure: BeneficiaryDisclosure;
  trust_state: ImpactTrustState;
  confirmation_requested: boolean;
  status: ContentStatus;
  published_at: string | null;
  deleted_at: string | null;
};

export type ImpactBeneficiaryRow = Timestamps & {
  id: string;
  impact_id: string;
  beneficiary_type: BeneficiaryType;
  beneficiary_profile_id: string | null;
  beneficiary_community_id: string | null;
  label: string | null;
  people_count: number | null;
  is_anonymous: boolean;
  consent_state: ConsentState;
};

export type NeedRow = Timestamps & {
  id: string;
  author_id: string;
  title: string;
  description: string;
  category_id: string | null;
  community_id: string | null;
  audience: NeedAudience;
  urgency: NeedUrgency;
  is_remote: boolean;
  city: string | null;
  region: string | null;
  country_code: string | null;
  language_codes: string[];
  visibility: VisibilityLevel;
  is_anonymous: boolean;
  status: NeedStatus;
  resolved_at: string | null;
  resolved_impact_id: string | null;
  deleted_at: string | null;
};

/** Masked read path: `author_id` is null for anonymous Needs. */
export type NeedPublicRow = Omit<NeedRow, 'author_id' | 'deleted_at'> & {
  author_id: string | null;
};

export type HelpOfferRow = Timestamps & {
  id: string;
  need_id: string;
  helper_id: string;
  message: string | null;
  status: HelpOfferStatus;
  accepted_at: string | null;
  completed_at: string | null;
  resulting_impact_id: string | null;
  /**
   * Phase 11. Whether this offer began from a recommendation — the only thing
   * matching records, so that it can be judged on help rather than clicks.
   */
  from_match: boolean;
};

export type RecognitionRow = Timestamps & {
  id: string;
  author_id: string;
  recipient_profile_id: string | null;
  impact_id: string | null;
  need_id: string | null;
  message: string;
  qualities: RecognitionQuality[];
  visibility: VisibilityLevel;
  consent_state: ConsentState;
  status: ContentStatus;
  deleted_at: string | null;
};

export type ImpactReactionRow = {
  id: string;
  impact_id: string;
  profile_id: string;
  reaction_type: ReactionType;
  created_at: string;
};

export type ImpactReplicationRow = Timestamps & {
  id: string;
  source_impact_id: string;
  replica_impact_id: string | null;
  declared_by: string;
  status: ReplicationStatus;
  note: string | null;
};

export type ImpactRelationRow = {
  id: string;
  parent_impact_id: string;
  child_impact_id: string;
  relation_type: ImpactRelationType;
  created_by: string | null;
  created_at: string;
};

export type NotificationRow = {
  id: string;
  recipient_id: string;
  type: string;
  entity_type: EntityType | null;
  entity_id: string | null;
  payload: Json;
  read_at: string | null;
  created_at: string;
};

export type ReportRow = Timestamps & {
  id: string;
  reporter_id: string | null;
  entity_type: EntityType;
  entity_id: string;
  reason: ReportReason;
  details: string | null;
  status: ReportStatus;
};

export type AuditLogRow = {
  id: number;
  event_type: string;
  actor_id: string | null;
  entity_type: string;
  entity_id: string | null;
  from_state: string | null;
  to_state: string | null;
  context: Json;
  occurred_at: string;
};

/**
 * Profile taxonomy rows.
 *
 * `profile_interests` and `profile_help_interests` are the same shape over the
 * same taxonomy on purpose — see the migration. They are separate types rather
 * than one alias so that a function taking "the things this person can help
 * with" cannot be handed "the things this person needs help with".
 */
export type ProfileInterestRow = {
  profile_id: string;
  category_id: string;
  created_at: string;
};

export type ProfileHelpInterestRow = {
  profile_id: string;
  category_id: string;
  created_at: string;
};

export type ProfileContributionModeRow = {
  profile_id: string;
  mode: ContributionMode;
  created_at: string;
};

export type ProfileLanguageRow = {
  profile_id: string;
  /** ISO 639-1, not an interface locale. */
  language_code: string;
  created_at: string;
};

/**
 * A domain event for the feed.
 *
 * Deliberately carries no content: everything the feed shows is joined from
 * the source table under the caller's own RLS, so a private story cannot leak
 * through a denormalised summary. See the Phase 5 migration.
 */
/**
 * A nomination of somebody who is not on the platform.
 *
 * Holds a name and an email supplied by a third party about a person who has
 * agreed to nothing — the most sensitive row in the schema. Readable only by
 * the nominator and, after claiming, the person themselves.
 */
/**
 * Per-type, per-channel notification choices.
 *
 * An absent row means the defaults — on for in-app and email, off for push —
 * so a new account is not silent and a new notification type needs no backfill.
 */
export type ProfileBlockRow = {
  blocker_id: string;
  blocked_id: string;
  reason: string | null;
  created_at: string;
};

export type ProfileMuteRow = {
  muter_id: string;
  muted_id: string;
  created_at: string;
};

/**
 * A reach restriction — "shadow moderation", with the paperwork that makes it
 * legitimate. `reason` and `policy_ref` are not nullable, and every row writes
 * an audit event.
 */
export type ProfileRestrictionRow = {
  id: string;
  profile_id: string;
  reason: string;
  policy_ref: string;
  imposed_by: string;
  expires_at: string | null;
  lifted_at: string | null;
  lifted_by: string | null;
  created_at: string;
};


/**
 * Reported or automatically flagged content awaiting a human.
 *
 * `signals` holds categories and scores only — never the content that was
 * screened. A moderation table containing a second copy of a private story
 * would put it outside the policies that govern the original.
 */
export type ModerationCaseRow = Timestamps & {
  id: string;
  entity_type: EntityType;
  entity_id: string;
  reported_by: string | null;
  source: ModerationSource;
  reason: ReportReason;
  signals: Json;
  status: ReportStatus;
  reviewed_by: string | null;
  resolution: string | null;
  resolved_at: string | null;
};

/**
 * Phase 11. What `needs_for_me` returns.
 *
 * No author, no requester, nothing about the person who asked — the shape is
 * the privacy guarantee, so it is worth reading it as one.
 */
export type NeedMatchRow = {
  need_id: string;
  title: string;
  description: string;
  category_id: string | null;
  urgency: NeedUrgency;
  city: string | null;
  region: string | null;
  is_remote: boolean;
  created_at: string;
  reasons: string[];
  strength: number;
};

export type NeedMatchDismissalRow = {
  profile_id: string;
  need_id: string;
  dismissed_at: string;
};

/** Phase 13. */
export type PersonRippleRow = {
  direct_people: number;
  inspired_people: number;
  replicated_initiatives: number;
  indirect_people: number;
  communities: number;
};

export type ImpactGraphNodeRow = {
  impact_id: string;
  parent_impact_id: string | null;
  title: string;
  city: string | null;
  depth: number;
  people_count: number;
  is_root: boolean;
};

export type MeaningfulStoryRow = {
  impact_id: string;
  title: string;
  happened_on: string | null;
  people_count: number;
  confirmed: boolean;
  recognitions: number;
  replications: number;
  is_shareable: boolean;
};

export type YearShareRow = {
  profile_id: string;
  year: number;
  token: string;
  created_at: string;
  revoked_at: string | null;
};

/** Phase 10. Staff membership is granted out of band; a client only reads it. */

export type PlatformStaffRow = {
  profile_id: string;
  role: StaffRole;
  granted_by: string | null;
  granted_at: string;
  revoked_at: string | null;
  note: string | null;
};

export type PlatformSettingsRow = {
  id: boolean;
  closed_beta: boolean;
  updated_at: string;
};

/** The content behind a moderation case, as `moderation_case_subject` returns it. */
export type ModerationSubjectRow = {
  entity_type: EntityType;
  entity_id: string;
  author_id: string | null;
  title: string | null;
  body: string | null;
  visibility: VisibilityLevel;
  status: string;
  created_at: string;
};

export type NotificationPreferenceRow = {
  profile_id: string;
  notification_type: string;
  in_app: boolean;
  email: boolean;
  push: boolean;
  /** How often, as opposed to whether. Phase 19. */
  email_frequency: EmailFrequency;
  updated_at: string;
};

export type HeroNominationRow = Timestamps & {
  id: string;
  recognition_id: string;
  nominated_by: string;
  nominee_name: string;
  nominee_email: string;
  claimed_by: string | null;
  claimed_at: string | null;
  expires_at: string;
};

/** Impact-oriented figures for one community. Never comparative. */
export type CommunityImpactSummaryRow = {
  community_id: string;
  actions: number;
  people_reached: number;
  replicated_initiatives: number;
  needs_resolved: number;
  members: number;
};

export type ActivityEventRow = {
  id: number;
  event_type: string;
  entity_type: EntityType;
  entity_id: string;
  actor_id: string | null;
  occurred_at: string;
};

/** One row of the feed, already filtered and ranked by the database. */
/**
 * One direction of a connection. A connection exists when both rows do.
 *
 * There is deliberately no status column: a half-acknowledged connection is
 * the absence of the second row, not a state on the first.
 */
export type ConnectionAcknowledgementRow = {
  from_profile_id: string;
  to_profile_id: string;
  created_at: string;
};

/** Content awaiting a screening pass. Trigger-written, service-role-drained. */
export type ScreeningQueueRow = {
  id: string;
  entity_type: EntityType;
  entity_id: string;
  trigger: 'publication' | 'report';
  status: 'pending' | 'screening' | 'done' | 'failed';
  attempts: number;
  last_error: string | null;
  created_at: string;
  completed_at: string | null;
};

/** One delivery attempt, per channel. Append-only, ids and a type only. */
export type NotificationDeliveryRow = {
  id: number;
  recipient_id: string | null;
  notification_id: string | null;
  notification_type: string;
  channel: 'in_app' | 'email' | 'push';
  outcome: 'sent' | 'failed' | 'skipped';
  provider_ref: string | null;
  detail: string | null;
  attempted_at: string;
};

/** A third party letting us down. Never a user id, never content. */
export type ServiceIncidentRow = {
  id: number;
  service: string;
  kind: string;
  detail: string | null;
  context: Json;
  occurred_at: string;
};

/**
 * One search hit. `slug` is populated for communities and null otherwise,
 * because a community page is addressed by slug and everything else by id.
 */
export type SearchResultRow = {
  kind: EntityType;
  id: string;
  slug: string | null;
  title: string;
  snippet: string | null;
  city: string | null;
  rank: number;
};

export type ActivityFeedRow = {
  event_id: number;
  event_type: string;
  entity_type: EntityType;
  entity_id: string;
  occurred_at: string;
  /** Null for the author of an anonymous Need. */
  actor_id: string | null;
  title: string | null;
  body: string | null;
  category_id: string | null;
  community_id: string | null;
  city: string | null;
  region: string | null;
  country_code: string | null;
  need_urgency: NeedUrgency | null;
  need_status: NeedStatus | null;
  impact_trust_state: ImpactTrustState | null;
  recognition_recipient_id: string | null;
  /** Place, interests and community only — never attention. */
  relevance: number;
};

/** Per-type tallies. There is no total column, by design. */
export type ImpactReactionSummaryRow = {
  impact_id: string;
  helped_someone: number;
  inspired_me: number;
  want_to_help: number;
  replicated: number;
};

export type NeedMessageRow = {
  id: string;
  need_id: string;
  help_offer_id: string;
  author_id: string;
  body: string;
  created_at: string;
  deleted_at: string | null;
};

/**
 * Read path for a Need conversation.
 *
 * `author_id` is null for messages from the requester of an anonymous Need —
 * masked by the view, not by the application. `from_requester` is what the
 * interface uses to place the two sides of the thread without needing an id.
 */
export type NeedMessagePublicRow = {
  id: string;
  need_id: string;
  help_offer_id: string;
  author_id: string | null;
  from_requester: boolean;
  body: string;
  created_at: string;
};

export type ImpactMediaRow = {
  id: string;
  impact_id: string;
  storage_path: string;
  mime_type: string;
  byte_size: number;
  alt_text: string | null;
  sort_order: number;
  created_at: string;
};

export type ImpactParticipantRow = Timestamps & {
  id: string;
  impact_id: string;
  participant_profile_id: string | null;
  label: string | null;
  consent_state: ConsentState;
};

/** Columns the database fills in for us on every insert. */
type Generated = 'id' | 'created_at' | 'updated_at';

type InsertOf<Row, Required extends keyof Row = never> = Partial<Omit<Row, Extract<Generated, keyof Row>>> &
  Pick<Row, Required> &
  Partial<Pick<Row, Extract<Generated, keyof Row>>>;

type UpdateOf<Row> = Partial<Omit<Row, 'id' | 'created_at'>>;

/**
 * Foreign-key metadata, used by postgrest-js to type `.select()` embeds.
 *
 * It is part of PostgREST's `GenericTable` contract, so leaving it out makes
 * the whole schema fail the constraint and every query silently degrade to
 * `never`. Beyond that, a table whose relationships are `[]` cannot be
 * embedded at all: `select('author:profiles(display_name)')` type-errors even
 * though the query works at runtime. Only the relationships the application
 * actually embeds are declared here; `npm run db:types` fills in the rest from
 * the live schema.
 */
type Relationship<Name extends string, Column extends string, Target extends string> = {
  /**
   * The literal constraint name, because a `select()` disambiguates between
   * two foreign keys to the same table with `profiles!impacts_author_id_fkey`.
   * Typing this as `string` makes that hint unresolvable.
   */
  foreignKeyName: Name;
  columns: [Column];
  isOneToOne: false;
  referencedRelation: Target;
  referencedColumns: ['id'];
};

interface TableDefinition<Row, Insert, Update, Relationships extends readonly unknown[] = []> {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: Relationships;
}

export interface Database {
  public: {
    Tables: {
      profiles: TableDefinition<ProfileRow, InsertOf<ProfileRow, 'id'>, UpdateOf<ProfileRow>>;
      profile_interests: TableDefinition<
        ProfileInterestRow,
        InsertOf<ProfileInterestRow, 'profile_id' | 'category_id'>,
        UpdateOf<ProfileInterestRow>
      >;
      profile_help_interests: TableDefinition<
        ProfileHelpInterestRow,
        InsertOf<ProfileHelpInterestRow, 'profile_id' | 'category_id'>,
        UpdateOf<ProfileHelpInterestRow>
      >;
      profile_contribution_modes: TableDefinition<
        ProfileContributionModeRow,
        InsertOf<ProfileContributionModeRow, 'profile_id' | 'mode'>,
        UpdateOf<ProfileContributionModeRow>
      >;
      profile_languages: TableDefinition<
        ProfileLanguageRow,
        InsertOf<ProfileLanguageRow, 'profile_id' | 'language_code'>,
        UpdateOf<ProfileLanguageRow>
      >;
      impact_categories: TableDefinition<
        ImpactCategoryRow,
        InsertOf<ImpactCategoryRow, 'slug'>,
        UpdateOf<ImpactCategoryRow>
      >;
      communities: TableDefinition<
        CommunityRow,
        InsertOf<CommunityRow, 'slug' | 'name'>,
        UpdateOf<CommunityRow>
      >;
      community_members: TableDefinition<
        CommunityMemberRow,
        InsertOf<CommunityMemberRow, 'community_id' | 'profile_id'>,
        UpdateOf<CommunityMemberRow>
      >;
      impacts: TableDefinition<
        ImpactRow,
        InsertOf<ImpactRow, 'author_id' | 'title' | 'story'>,
        UpdateOf<ImpactRow>,
        [
          Relationship<'impacts_author_id_fkey', 'author_id', 'profiles'>,
          Relationship<'impacts_category_id_fkey', 'category_id', 'impact_categories'>,
          Relationship<'impacts_secondary_category_id_fkey', 'secondary_category_id', 'impact_categories'>,
          Relationship<'impacts_community_id_fkey', 'community_id', 'communities'>,
        ]
      >;
      profile_blocks: TableDefinition<
        ProfileBlockRow,
        InsertOf<ProfileBlockRow, 'blocker_id' | 'blocked_id'>,
        UpdateOf<ProfileBlockRow>,
        [
          Relationship<'profile_blocks_blocker_id_fkey', 'blocker_id', 'profiles'>,
          Relationship<'profile_blocks_blocked_id_fkey', 'blocked_id', 'profiles'>,
        ]
      >;
      profile_mutes: TableDefinition<
        ProfileMuteRow,
        InsertOf<ProfileMuteRow, 'muter_id' | 'muted_id'>,
        UpdateOf<ProfileMuteRow>,
        [
          Relationship<'profile_mutes_muter_id_fkey', 'muter_id', 'profiles'>,
          Relationship<'profile_mutes_muted_id_fkey', 'muted_id', 'profiles'>,
        ]
      >;
      profile_restrictions: TableDefinition<
        ProfileRestrictionRow,
        InsertOf<ProfileRestrictionRow, 'profile_id' | 'reason' | 'policy_ref' | 'imposed_by'>,
        UpdateOf<ProfileRestrictionRow>,
        [Relationship<'profile_restrictions_profile_id_fkey', 'profile_id', 'profiles'>]
      >;
      moderation_cases: TableDefinition<
        ModerationCaseRow,
        InsertOf<ModerationCaseRow, 'entity_type' | 'entity_id' | 'reason'>,
        UpdateOf<ModerationCaseRow>,
        [Relationship<'moderation_cases_reported_by_fkey', 'reported_by', 'profiles'>]
      >;
      connection_acknowledgements: TableDefinition<
        ConnectionAcknowledgementRow,
        InsertOf<ConnectionAcknowledgementRow, 'from_profile_id' | 'to_profile_id'>,
        UpdateOf<ConnectionAcknowledgementRow>
      >;
      screening_queue: TableDefinition<
        ScreeningQueueRow,
        InsertOf<ScreeningQueueRow, 'entity_type' | 'entity_id' | 'trigger'>,
        UpdateOf<ScreeningQueueRow>
      >;
      notification_deliveries: TableDefinition<
        NotificationDeliveryRow,
        InsertOf<NotificationDeliveryRow, 'notification_type' | 'channel' | 'outcome'>,
        UpdateOf<NotificationDeliveryRow>
      >;
      service_incidents: TableDefinition<
        ServiceIncidentRow,
        InsertOf<ServiceIncidentRow, 'service' | 'kind'>,
        UpdateOf<ServiceIncidentRow>
      >;
      notification_preferences: TableDefinition<
        NotificationPreferenceRow,
        InsertOf<NotificationPreferenceRow, 'profile_id' | 'notification_type'>,
        UpdateOf<NotificationPreferenceRow>,
        [Relationship<'notification_preferences_profile_id_fkey', 'profile_id', 'profiles'>]
      >;
      hero_nominations: TableDefinition<
        HeroNominationRow,
        InsertOf<
          HeroNominationRow,
          'recognition_id' | 'nominated_by' | 'nominee_name' | 'nominee_email'
        >,
        UpdateOf<HeroNominationRow>,
        [
          Relationship<'hero_nominations_recognition_id_fkey', 'recognition_id', 'recognitions'>,
          Relationship<'hero_nominations_nominated_by_fkey', 'nominated_by', 'profiles'>,
        ]
      >;
      activity_events: TableDefinition<
        ActivityEventRow,
        InsertOf<ActivityEventRow, 'event_type' | 'entity_type' | 'entity_id'>,
        UpdateOf<ActivityEventRow>,
        [Relationship<'activity_events_actor_id_fkey', 'actor_id', 'profiles'>]
      >;
      need_messages: TableDefinition<
        NeedMessageRow,
        InsertOf<NeedMessageRow, 'need_id' | 'help_offer_id' | 'author_id' | 'body'>,
        UpdateOf<NeedMessageRow>,
        [
          Relationship<'need_messages_need_id_fkey', 'need_id', 'needs'>,
          Relationship<'need_messages_help_offer_id_fkey', 'help_offer_id', 'help_offers'>,
          Relationship<'need_messages_author_id_fkey', 'author_id', 'profiles'>,
        ]
      >;
      impact_media: TableDefinition<
        ImpactMediaRow,
        InsertOf<ImpactMediaRow, 'impact_id' | 'storage_path' | 'mime_type' | 'byte_size'>,
        UpdateOf<ImpactMediaRow>,
        [Relationship<'impact_media_impact_id_fkey', 'impact_id', 'impacts'>]
      >;
      impact_participants: TableDefinition<
        ImpactParticipantRow,
        InsertOf<ImpactParticipantRow, 'impact_id'>,
        UpdateOf<ImpactParticipantRow>,
        [
          Relationship<'impact_participants_impact_id_fkey', 'impact_id', 'impacts'>,
          Relationship<'impact_participants_participant_profile_id_fkey', 'participant_profile_id', 'profiles'>,
        ]
      >;
      impact_beneficiaries: TableDefinition<
        ImpactBeneficiaryRow,
        InsertOf<ImpactBeneficiaryRow, 'impact_id'>,
        UpdateOf<ImpactBeneficiaryRow>,
        [
          Relationship<'impact_beneficiaries_impact_id_fkey', 'impact_id', 'impacts'>,
          Relationship<'impact_beneficiaries_beneficiary_profile_id_fkey', 'beneficiary_profile_id', 'profiles'>,
          Relationship<'impact_beneficiaries_beneficiary_community_id_fkey', 'beneficiary_community_id', 'communities'>,
        ]
      >;
      needs: TableDefinition<
        NeedRow,
        InsertOf<NeedRow, 'author_id' | 'title' | 'description'>,
        UpdateOf<NeedRow>,
        [
          Relationship<'needs_author_id_fkey', 'author_id', 'profiles'>,
          Relationship<'needs_category_id_fkey', 'category_id', 'impact_categories'>,
          Relationship<'needs_community_id_fkey', 'community_id', 'communities'>,
          Relationship<'needs_resolved_impact_id_fkey', 'resolved_impact_id', 'impacts'>,
        ]
      >;
      help_offers: TableDefinition<
        HelpOfferRow,
        InsertOf<HelpOfferRow, 'need_id' | 'helper_id'>,
        UpdateOf<HelpOfferRow>,
        [
          Relationship<'help_offers_need_id_fkey', 'need_id', 'needs'>,
          Relationship<'help_offers_helper_id_fkey', 'helper_id', 'profiles'>,
          Relationship<'help_offers_resulting_impact_id_fkey', 'resulting_impact_id', 'impacts'>,
        ]
      >;
      recognitions: TableDefinition<
        RecognitionRow,
        InsertOf<RecognitionRow, 'author_id' | 'message'>,
        UpdateOf<RecognitionRow>,
        [
          Relationship<'recognitions_author_id_fkey', 'author_id', 'profiles'>,
          Relationship<'recognitions_recipient_profile_id_fkey', 'recipient_profile_id', 'profiles'>,
          Relationship<'recognitions_impact_id_fkey', 'impact_id', 'impacts'>,
          Relationship<'recognitions_need_id_fkey', 'need_id', 'needs'>,
        ]
      >;
      impact_reactions: TableDefinition<
        ImpactReactionRow,
        InsertOf<ImpactReactionRow, 'impact_id' | 'profile_id' | 'reaction_type'>,
        UpdateOf<ImpactReactionRow>
      >;
      impact_replications: TableDefinition<
        ImpactReplicationRow,
        InsertOf<ImpactReplicationRow, 'source_impact_id' | 'declared_by'>,
        UpdateOf<ImpactReplicationRow>
      >;
      impact_relations: TableDefinition<
        ImpactRelationRow,
        InsertOf<ImpactRelationRow, 'parent_impact_id' | 'child_impact_id'>,
        UpdateOf<ImpactRelationRow>
      >;
      notifications: TableDefinition<
        NotificationRow,
        InsertOf<NotificationRow, 'recipient_id' | 'type'>,
        UpdateOf<NotificationRow>
      >;
      reports: TableDefinition<
        ReportRow,
        InsertOf<ReportRow, 'entity_type' | 'entity_id' | 'reason'>,
        UpdateOf<ReportRow>
      >;
      audit_logs: TableDefinition<
        AuditLogRow,
        InsertOf<AuditLogRow, 'event_type' | 'entity_type'>,
        UpdateOf<AuditLogRow>
      >;
      platform_staff: TableDefinition<
        PlatformStaffRow,
        InsertOf<PlatformStaffRow, 'profile_id'>,
        UpdateOf<PlatformStaffRow>
      >;
      platform_settings: TableDefinition<
        PlatformSettingsRow,
        InsertOf<PlatformSettingsRow, 'id'>,
        UpdateOf<PlatformSettingsRow>
      >;
      need_match_dismissals: TableDefinition<
        NeedMatchDismissalRow,
        InsertOf<NeedMatchDismissalRow, 'profile_id' | 'need_id'>,
        UpdateOf<NeedMatchDismissalRow>
      >;
      year_shares: TableDefinition<
        YearShareRow,
        InsertOf<YearShareRow, 'profile_id' | 'year'>,
        UpdateOf<YearShareRow>
      >;
    };
    Views: {
      needs_public: {
        Row: NeedPublicRow;
        Relationships: [];
      };
      need_messages_public: {
        Row: NeedMessagePublicRow;
        Relationships: [];
      };
      activity_feed: {
        Row: ActivityFeedRow;
        Relationships: [];
      };
      impact_reaction_summary: {
        Row: ImpactReactionSummaryRow;
        Relationships: [];
      };
      community_impact_summary: {
        Row: CommunityImpactSummaryRow;
        Relationships: [];
      };
    };
    Functions: {
      /** Authoritative profile read predicate; see the Phase 2 migration. */
      can_read_profile: { Args: { p_profile_id: string }; Returns: boolean };
      is_community_member: { Args: { p_community_id: string }; Returns: boolean };
      is_community_moderator: { Args: { p_community_id: string }; Returns: boolean };
      shares_community_with: { Args: { p_profile_id: string }; Returns: boolean };
      can_read_impact: { Args: { p_impact_id: string }; Returns: boolean };
      /**
       * Whole-selection setters. They replace the caller's rows atomically —
       * see the Phase 2 migration for why this is not a delete plus an insert
       * from the client.
       */
      set_profile_interests: { Args: { p_slugs: string[] }; Returns: undefined };
      set_profile_help_interests: { Args: { p_slugs: string[] }; Returns: undefined };
      set_profile_contribution_modes: {
        Args: { p_modes: ContributionMode[] };
        Returns: undefined;
      };
      set_profile_languages: { Args: { p_codes: string[] }; Returns: undefined };
      is_offer_participant: { Args: { p_help_offer_id: string }; Returns: boolean };
      can_read_activity: {
        Args: { p_entity_type: EntityType; p_entity_id: string };
        Returns: boolean;
      };
      claim_hero_nominations: { Args: Record<string, never>; Returns: number };
      mark_notifications_read: { Args: Record<string, never>; Returns: number };
      is_blocked_with: { Args: { p_other_id: string }; Returns: boolean };
      has_muted: { Args: { p_other_id: string }; Returns: boolean };
      is_restricted: { Args: { p_profile_id: string }; Returns: boolean };
      file_report: {
        Args: {
          p_entity_type: EntityType;
          p_entity_id: string;
          p_reason: ReportReason;
          p_details?: string | null;
        };
        Returns: string;
      };
      /** Evidence-derived labels. A function, never a stored score. */
      trust_signals: {
        Args: { p_profile_id: string };
        Returns: { signal: string; evidence_count: number }[];
      };
      export_my_data: { Args: Record<string, never>; Returns: Json };
      withdraw_all_consent: { Args: Record<string, never>; Returns: number };
      delete_my_account: { Args: Record<string, never>; Returns: undefined };
      purge_expired_data: { Args: Record<string, never>; Returns: Json };
      wants_notification: {
        Args: { p_profile_id: string; p_type: string; p_channel?: string };
        Returns: boolean;
      };
      impact_relation_would_cycle: {
        Args: { p_parent_id: string; p_child_id: string };
        Returns: boolean;
      };
      impact_descendants: {
        Args: { p_impact_id: string; p_max_depth?: number };
        Returns: { impact_id: string; depth: number; parent_id: string }[];
      };
      impact_ancestors: {
        Args: { p_impact_id: string; p_max_depth?: number };
        Returns: { impact_id: string; depth: number }[];
      };
      /** The four Ripple figures, kept distinct. See the Phase 7 migration. */
      impact_ripple: {
        Args: { p_impact_id: string };
        Returns: {
          direct_people: number;
          inspired_people: number;
          replicated_initiatives: number;
          indirect_people: number;
          chain_depth: number;
        }[];
      };
      pending_hero_nominations: { Args: Record<string, never>; Returns: number };
      needs_near: {
        Args: { p_city: string | null; p_region: string | null; p_limit?: number };
        Returns: NeedPublicRow[];
      };
      /**
       * Trust state is writable ONLY through these. A guard trigger refuses a
       * direct UPDATE, so an author cannot promote their own story — see the
       * Phase 3 migration.
       */
      may_confirm_impact: {
        Args: { p_impact_id: string; p_state: ImpactTrustState };
        Returns: boolean;
      };
      confirm_impact: {
        Args: { p_impact_id: string; p_state: ImpactTrustState };
        Returns: ImpactTrustState;
      };
      revoke_impact_confirmation: {
        Args: { p_impact_id: string };
        Returns: ImpactTrustState;
      };
      /** Phase 10. */
      is_platform_staff: { Args: { p_role?: StaffRole }; Returns: boolean };
      has_beta_access: { Args: Record<string, never>; Returns: boolean };
      moderation_case_subject: {
        Args: { p_case_id: string };
        Returns: ModerationSubjectRow[];
      };
      resolve_moderation_case: {
        Args: {
          p_case_id: string;
          p_status: ReportStatus;
          p_action?: string;
          p_resolution?: string;
        };
        Returns: ModerationCaseRow;
      };
      product_metrics: {
        Args: { p_from?: string; p_to?: string };
        Returns: { metric: string; value: number }[];
      };
      loop_health: {
        Args: { p_from?: string; p_to?: string };
        Returns: { stage: string; numerator: number; denominator: number }[];
      };
      /** Phase 11. */
      needs_for_me: {
        Args: { p_limit?: number };
        Returns: NeedMatchRow[];
      };
      dismiss_need_match: { Args: { p_need_id: string }; Returns: undefined };
      /**
       * Phase 13. All reader-scoped, all derived, none stored — see the
       * migration for why a footprint is five rows in five units rather than
       * one row with a total.
       */
      person_ripple: { Args: { p_profile_id: string }; Returns: PersonRippleRow[] };
      impact_footprint: {
        Args: { p_profile_id: string };
        Returns: { dimension: string; value: number; unit: string }[];
      };
      impact_graph: {
        Args: { p_impact_id: string; p_depth?: number };
        Returns: ImpactGraphNodeRow[];
      };
      year_of_impact: {
        Args: { p_year: number };
        Returns: { metric: string; value: number; unit: string }[];
      };
      meaningful_stories: {
        Args: { p_year: number; p_limit?: number };
        Returns: MeaningfulStoryRow[];
      };
      shared_year: {
        Args: { p_token: string };
        Returns: { metric: string; value: number; unit: string }[];
      };
      /**
       * Phase 18. Local discovery for the other two things that have a place,
       * a keyset page of the feed, and search.
       */
      impacts_near: {
        Args: { p_city: string | null; p_region: string | null; p_limit?: number };
        Returns: ImpactRow[];
      };
      communities_near: {
        Args: { p_city: string | null; p_region: string | null; p_limit?: number };
        Returns: CommunityRow[];
      };
      activity_feed_page: {
        Args: {
          p_event_types?: string[];
          p_after_relevance?: number;
          p_after_occurred_at?: string;
          p_after_event_id?: number;
          p_limit?: number;
        };
        Returns: ActivityFeedRow[];
      };
      search_everything: {
        Args: { p_query: string; p_locale?: Locale; p_limit?: number };
        Returns: SearchResultRow[];
      };
      /**
       * Phase 19. Everything here is service-role only: a cron job has no
       * `auth.uid()`, and none of it is reachable from a client.
       */
      claim_screening_batch: {
        Args: { p_limit?: number };
        Returns: {
          id: string;
          entity_type: EntityType;
          entity_id: string;
          trigger: 'publication' | 'report';
          attempts: number;
        }[];
      };
      mark_screening_result: {
        Args: { p_id: string; p_ok: boolean; p_error?: string };
        Returns: undefined;
      };
      requeue_stale_screenings: { Args: Record<string, never>; Returns: number };
      requeue_stale_emails: { Args: Record<string, never>; Returns: number };
      record_service_incident: {
        Args: { p_service: string; p_kind: string; p_detail?: string | null; p_context?: Json };
        Returns: undefined;
      };
      service_health: {
        Args: { p_days?: number };
        Returns: { service: string; kind: string; incidents: number; last_seen: string }[];
      };
      /**
       * Phase 21. `my_connections` and `pending_acknowledgements` take no
       * argument, which is the design: there is no way to ask about somebody
       * else's connections, because a readable connection list is a follower
       * list with a different word on it.
       */
      may_acknowledge_connection: { Args: { p_other_id: string }; Returns: boolean };
      are_connected: { Args: { p_a: string; p_b: string }; Returns: boolean };
      connection_status: { Args: { p_other_id: string }; Returns: ConnectionStatus };
      my_connections: {
        Args: Record<string, never>;
        Returns: { profile_id: string; connected_since: string }[];
      };
      pending_acknowledgements: {
        Args: Record<string, never>;
        Returns: { profile_id: string; acknowledged_at: string }[];
      };
    };
    Enums: {
      app_locale: Locale;
      visibility_level: VisibilityLevel;
      beneficiary_disclosure: BeneficiaryDisclosure;
      beneficiary_type: BeneficiaryType;
      impact_trust_state: ImpactTrustState;
      content_status: ContentStatus;
      need_status: NeedStatus;
      help_offer_status: HelpOfferStatus;
      need_urgency: NeedUrgency;
      need_audience: NeedAudience;
      reaction_type: ReactionType;
      recognition_quality: RecognitionQuality;
      consent_state: ConsentState;
      community_type: CommunityType;
      community_role: CommunityRole;
      membership_state: MembershipState;
      community_join_policy: CommunityJoinPolicy;
      contribution_mode: ContributionMode;
      moderation_source: ModerationSource;
      impact_relation_type: ImpactRelationType;
      replication_status: ReplicationStatus;
      report_reason: ReportReason;
      report_status: ReportStatus;
      entity_status: EntityStatus;
      entity_type: EntityType;
      staff_role: StaffRole;
      email_frequency: EmailFrequency;
    };
  };
}
