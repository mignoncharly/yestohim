import 'server-only';

import { isSupabaseConfigured } from '@/lib/env';
import { createClient } from '@/lib/supabase/server';
import type { ConnectionStatus } from '@/lib/validation/enums';

/**
 * Connections.
 *
 * A connection is two people who have actually helped each other and have both
 * said so. `docs/connections.md` argues the design; what matters here is the
 * shape of the reads, and one absence:
 *
 * **There is no function that lists somebody else's connections.** Not here
 * and not in the database. A readable connection list on a profile is a
 * follower list with a different word on it, and it is the shape every social
 * graph mechanic this product refuses gets built from. `my_connections()`
 * takes no argument, which is what makes that structural rather than a
 * convention.
 *
 * Nothing here returns a count. The profile renders a list of people or
 * nothing at all.
 */

export interface ConnectedPerson {
  profileId: string;
  displayName: string | null;
  avatarPath: string | null;
  mission: string | null;
  /** When the second acknowledgement arrived. */
  since: string;
}

export interface PendingAcknowledgement {
  profileId: string;
  displayName: string | null;
  avatarPath: string | null;
  acknowledgedAt: string;
}

/** Where the viewer stands with one person. */
export async function getConnectionStatus(otherId: string): Promise<ConnectionStatus> {
  if (!isSupabaseConfigured()) return 'none';

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('connection_status', { p_other_id: otherId });

  // Fail closed: an error means no control is drawn, which is the same outcome
  // as having nothing between the two people.
  return error ? 'none' : ((data as ConnectionStatus) ?? 'none');
}

/**
 * The viewer's own connections, with enough to render a person.
 *
 * The profile lookup is a second query rather than an embed because
 * `my_connections()` is a set-returning function and PostgREST cannot embed
 * through one. It runs under the caller's policies, so a connection whose
 * profile has since become unreadable simply drops out.
 */
export async function listMyConnections(): Promise<ConnectedPerson[]> {
  if (!isSupabaseConfigured()) return [];

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('my_connections');
  if (error || !data || data.length === 0) return [];

  const people = await profilesById(
    supabase,
    data.map((row) => row.profile_id),
  );

  return data
    .map((row) => {
      const person = people.get(row.profile_id);
      return person
        ? {
            profileId: row.profile_id,
            displayName: person.display_name,
            avatarPath: person.avatar_path,
            mission: person.mission,
            since: row.connected_since,
          }
        : null;
    })
    .filter((person): person is ConnectedPerson => person !== null);
}

/**
 * People who have acknowledged the viewer and are waiting for an answer.
 *
 * This exists because a mutual mechanism where both sides have to guess is a
 * mechanism that never completes. It is a short list of people the viewer has
 * already worked with — never a stream, never a badge, never a number in the
 * navigation.
 */
export async function listPendingAcknowledgements(): Promise<PendingAcknowledgement[]> {
  if (!isSupabaseConfigured()) return [];

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('pending_acknowledgements');
  if (error || !data || data.length === 0) return [];

  const people = await profilesById(
    supabase,
    data.map((row) => row.profile_id),
  );

  return data
    .map((row) => {
      const person = people.get(row.profile_id);
      return person
        ? {
            profileId: row.profile_id,
            displayName: person.display_name,
            avatarPath: person.avatar_path,
            acknowledgedAt: row.acknowledged_at,
          }
        : null;
    })
    .filter((person): person is PendingAcknowledgement => person !== null);
}

/**
 * The ids the permission mirror needs.
 *
 * `src/lib/permissions` answers "may this viewer see that" without a database,
 * and `connections` is now one of the answers it has to give. This is the one
 * place that hydrates it.
 */
export async function listConnectionIds(): Promise<string[]> {
  if (!isSupabaseConfigured()) return [];

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('my_connections');
  return error || !data ? [] : data.map((row) => row.profile_id);
}

async function profilesById(
  supabase: Awaited<ReturnType<typeof createClient>>,
  ids: readonly string[],
) {
  const { data } = await supabase
    .from('profiles')
    .select('id, display_name, avatar_path, mission')
    .in('id', [...new Set(ids)]);

  return new Map((data ?? []).map((row) => [row.id, row]));
}
