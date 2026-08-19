/**
 * Upload validation.
 *
 * Rules enforced here (and re-enforced by Storage policies in
 * `supabase/migrations/*_storage.sql`):
 *  - MIME allowlist, never a blocklist;
 *  - hard size limits per bucket;
 *  - server-generated, non-guessable filenames — the client never chooses a
 *    storage path, so it cannot overwrite or probe someone else's object;
 *  - the extension is derived from the accepted MIME type, not from the name
 *    the browser sent.
 *
 * Hooks for later capabilities (malware scanning, image moderation) attach to
 * `UploadDescriptor` without changing callers.
 */

import { z } from 'zod';

export const IMAGE_MIME_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
} as const;

export type AllowedImageMimeType = keyof typeof IMAGE_MIME_TYPES;

export const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_IMPACT_MEDIA_BYTES = 8 * 1024 * 1024; // 8 MB

/**
 * Storage buckets.
 * `avatars` is public-read; everything else is private and only reachable
 * through a short-lived signed URL issued after an authorization check.
 */
export const STORAGE_BUCKETS = {
  avatars: {
    name: 'avatars',
    public: true,
    maxBytes: MAX_AVATAR_BYTES,
    mimeTypes: IMAGE_MIME_TYPES,
  },
  impactMedia: {
    name: 'impact-media',
    public: false,
    maxBytes: MAX_IMPACT_MEDIA_BYTES,
    mimeTypes: IMAGE_MIME_TYPES,
  },
} as const;

export type StorageBucketKey = keyof typeof STORAGE_BUCKETS;

export const storageBucketKeySchema = z.enum(
  Object.keys(STORAGE_BUCKETS) as [StorageBucketKey, ...StorageBucketKey[]],
);

export type UploadValidationError =
  | 'upload.errors.missingFile'
  | 'upload.errors.emptyFile'
  | 'upload.errors.mimeNotAllowed'
  | 'upload.errors.tooLarge';

export type UploadValidationResult =
  | { ok: true; mimeType: AllowedImageMimeType; extension: string; size: number }
  | { ok: false; error: UploadValidationError };

/** Minimal shape of a browser `File`, so this stays testable in Node. */
export interface UploadCandidate {
  readonly size: number;
  readonly type: string;
}

export function validateUpload(
  bucket: StorageBucketKey,
  file: UploadCandidate | null | undefined,
): UploadValidationResult {
  if (!file) {
    return { ok: false, error: 'upload.errors.missingFile' };
  }

  const config = STORAGE_BUCKETS[bucket];

  if (file.size <= 0) {
    return { ok: false, error: 'upload.errors.emptyFile' };
  }

  // Strip any `; charset=…` parameter before matching the allowlist.
  const mimeType = file.type.split(';')[0]?.trim().toLowerCase() ?? '';
  const extension = (config.mimeTypes as Record<string, string | undefined>)[mimeType];

  if (!extension) {
    return { ok: false, error: 'upload.errors.mimeNotAllowed' };
  }

  if (file.size > config.maxBytes) {
    return { ok: false, error: 'upload.errors.tooLarge' };
  }

  return {
    ok: true,
    mimeType: mimeType as AllowedImageMimeType,
    extension,
    size: file.size,
  };
}

/**
 * Builds the storage object path.
 *
 * The owner's id is the first path segment: Storage policies compare it with
 * `auth.uid()`, so a user can only ever write inside their own folder. The
 * basename is random — a leaked bucket listing still reveals nothing about the
 * content, and no client-supplied string reaches the filesystem.
 */
export function buildObjectPath(ownerId: string, extension: string): string {
  const random = crypto.randomUUID().replaceAll('-', '');
  return `${ownerId}/${Date.now().toString(36)}-${random}.${extension}`;
}
