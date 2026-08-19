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
  ContributionMode,
  ContentStatus,
  EntityStatus,
  EntityType,
  HelpOfferStatus,
  ImpactRelationType,
  ImpactTrustState,
  Locale,
  MembershipState,
  NeedAudience,
  NeedStatus,
  NeedUrgency,
  ReactionType,
  RecognitionQuality,
  ReplicationStatus,
  ReportReason,
  ReportStatus,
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
      impact_relation_type: ImpactRelationType;
      replication_status: ReplicationStatus;
      report_reason: ReportReason;
      report_status: ReportStatus;
      entity_status: EntityStatus;
      entity_type: EntityType;
    };
  };
}
