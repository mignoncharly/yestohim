'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { isSupabaseConfigured } from '@/lib/env';
import { getPathname } from '@/lib/i18n/navigation';
import { routing } from '@/lib/i18n/routing';
import { createClient } from '@/lib/supabase/server';
import { formError, formSuccess, fromZodError, type FormState } from '@/lib/forms/state';
import { localeParamSchema, uuidSchema } from '@/lib/validation/common';
import type { Locale } from '@/lib/validation/enums';

/**
 * Deciding a moderation case.
 *
 * Two dispositions, and no third. "Warn the author", "shadow-limit", "reduce
 * reach" all sound gentler than removal and are worse: they are decisions
 * taken about somebody without telling them, which is the behaviour this
 * product exists to be an alternative to. Either the content stays, or it goes
 * and there is a record of who decided that and why.
 */

function localeFrom(form: FormData): Locale {
  const parsed = localeParamSchema.safeParse(form.get('locale'));
  return parsed.success ? parsed.data : routing.defaultLocale;
}

const decisionSchema = z.object({
  caseId: uuidSchema,
  action: z.enum(['none', 'remove_content']),
  resolution: z.string().trim().min(1).max(2_000),
});

export async function decideCaseAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isSupabaseConfigured()) return formError('auth.errors.notConfigured');

  const locale = localeFrom(form);
  const parsed = decisionSchema.safeParse({
    caseId: form.get('caseId'),
    action: form.get('action'),
    resolution: form.get('resolution'),
  });
  if (!parsed.success) return fromZodError(parsed.error, 'staff.errors.decisionFailed');

  const supabase = await createClient();
  const { error } = await supabase.rpc('resolve_moderation_case', {
    p_case_id: parsed.data.caseId,
    // Removing something is a resolution; leaving it is a dismissal. The
    // wording matters in the audit log, which is the only place this is read
    // back.
    p_status: parsed.data.action === 'remove_content' ? 'resolved' : 'dismissed',
    p_action: parsed.data.action,
    p_resolution: parsed.data.resolution,
  });

  // The function raises for a non-moderator, so a failure here is either that
  // or a closed case. Neither deserves a detailed message: whoever is seeing
  // it has already been told they are not the moderator.
  if (error) return formError('staff.errors.decisionFailed');

  revalidatePath(getPathname({ href: '/staff', locale }));
  return formSuccess('staff.done');
}
