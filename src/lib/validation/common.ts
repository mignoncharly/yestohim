/**
 * Shared primitive schemas.
 *
 * Everything that crosses a trust boundary — form input, server action
 * argument, route handler body, search param — is parsed with one of these.
 * Browser-side validation is a convenience; the server-side parse is the rule.
 */

import { z } from 'zod';
import { LOCALES } from './enums';

/** Longest free-text field the product currently accepts (an impact story). */
export const MAX_STORY_LENGTH = 5_000;
export const MAX_TITLE_LENGTH = 140;
export const MAX_SHORT_TEXT_LENGTH = 280;
export const MAX_NAME_LENGTH = 80;

/**
 * Control characters that are never legitimate user input. Newline, carriage
 * return and tab are deliberately allowed; the rest are a known vector for log
 * and header injection and for hiding content from moderators.
 */
function hasControlCharacters(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code === 9 || code === 10 || code === 13) continue;
    if (code < 32 || code === 127) return true;
  }
  return false;
}

export const uuidSchema = z.uuid();

export const localeParamSchema = z.enum(LOCALES);

/** Trimmed, non-empty text with a hard upper bound. */
export function textSchema(max: number, { min = 1 }: { min?: number } = {}) {
  return z
    .string()
    .transform((value) => value.trim())
    .pipe(
      z
        .string()
        .min(min)
        .max(max)
        .refine((value) => !hasControlCharacters(value), {
          message: 'validation.controlCharacters',
        }),
    );
}

export const titleSchema = textSchema(MAX_TITLE_LENGTH);
export const shortTextSchema = textSchema(MAX_SHORT_TEXT_LENGTH);
export const storySchema = textSchema(MAX_STORY_LENGTH);
export const displayNameSchema = textSchema(MAX_NAME_LENGTH, { min: 2 });

/** Optional free text: empty string is normalised to `null`, not `""`. */
export function optionalTextSchema(max: number) {
  return z
    .string()
    .transform((value) => {
      const trimmed = value.trim();
      return trimmed.length === 0 ? null : trimmed;
    })
    .pipe(z.string().max(max).nullable());
}

/**
 * Voluntary, coarse location. The product never asks for a street address and
 * never stores one — city / region / country is the maximum precision.
 */
export const locationSchema = z.object({
  city: optionalTextSchema(MAX_NAME_LENGTH),
  region: optionalTextSchema(MAX_NAME_LENGTH),
  countryCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/, { message: 'validation.countryCode' })
    .nullable(),
});
export type LocationInput = z.infer<typeof locationSchema>;

/** Bounded pagination. Prevents unbounded reads driven by query params. */
export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).max(1_000).default(1),
  perPage: z.coerce.number().int().min(1).max(50).default(20),
});
export type Pagination = z.infer<typeof paginationSchema>;

/**
 * Parses untrusted search params. Unknown keys are dropped and an invalid set
 * yields `null` rather than throwing, because a malformed URL should render a
 * page, not a 500.
 */
export function parseSearchParams<T extends z.ZodType>(
  schema: T,
  params: Record<string, string | string[] | undefined>,
): z.infer<T> | null {
  const flat: Record<string, string> = {};
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === 'string') {
      flat[key] = value;
    } else if (Array.isArray(value) && typeof value[0] === 'string') {
      flat[key] = value[0];
    }
  }
  const result = schema.safeParse(flat);
  return result.success ? (result.data as z.infer<T>) : null;
}
