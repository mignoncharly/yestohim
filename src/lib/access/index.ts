import 'server-only';

import { cache } from 'react';
import { createClient } from '@/lib/supabase/server';
import type { StaffRole } from '@/lib/validation/enums';

/**
 * Who is allowed in, and who is allowed to moderate.
 *
 * Both questions are answered by the database rather than here. That is not
 * ceremony: a check in application code is a check that a second entry point
 * can forget, and the closed beta is the kind of thing that gets forgotten in
 * exactly one route handler.
 */

export type { StaffRole };

/**
 * Whether this account is admitted to the closed beta.
 *
 * Note the failure direction: any error answers *false*. During a closed beta
 * the safe failure is a locked door, not an open one.
 *
 * Cached per request, because it sits on the guard every page calls.
 */
export const hasBetaAccess = cache(async (): Promise<boolean> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('has_beta_access');
  if (error) return false;
  return data === true;
});

export const isStaff = cache(async (role?: StaffRole): Promise<boolean> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('is_platform_staff', {
    p_role: role ?? undefined,
  });
  if (error) return false;
  return data === true;
});

/**
 * Whether the closed beta is running at all.
 *
 * Read separately from `hasBetaAccess` because the waiting-list page needs to
 * know the difference between "you are not on the list" and "there is no list
 * any more", and so does anything deciding whether to show a sign-up form.
 */
export async function isClosedBeta(): Promise<boolean> {
  const supabase = await createClient();
  const { data } = await supabase
    .from('platform_settings')
    .select('closed_beta')
    .maybeSingle();
  return data?.closed_beta ?? true;
}
