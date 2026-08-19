import 'server-only';

import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import {
  buildObjectPath,
  STORAGE_BUCKETS,
  validateUpload,
  type StorageBucketKey,
  type UploadValidationError,
} from '@/lib/validation/upload';

/**
 * Server-side upload path.
 *
 * The whole point of routing uploads through here is that the client never
 * chooses the storage path. It sends bytes; the server decides where they go,
 * under the owner's uuid, with a random basename and an extension derived from
 * the accepted MIME type. Combined with the Storage policies, a user cannot
 * overwrite, enumerate or guess anyone else's object.
 *
 * The upload itself runs with the caller's own session, so Storage RLS applies
 * a second time — the service role is used only to mint signed URLs after an
 * authorization decision has already been made.
 */

export type UploadFailure =
  | { ok: false; error: UploadValidationError }
  | { ok: false; error: 'upload.errors.notAuthenticated' }
  | { ok: false; error: 'upload.errors.storageRejected'; detail?: string };

export type UploadSuccess = {
  ok: true;
  bucket: string;
  path: string;
  size: number;
  mimeType: string;
};

export type UploadResult = UploadSuccess | UploadFailure;

export async function uploadUserAsset(
  bucketKey: StorageBucketKey,
  file: File | null,
): Promise<UploadResult> {
  const validation = validateUpload(bucketKey, file);
  if (!validation.ok) {
    return { ok: false, error: validation.error };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: 'upload.errors.notAuthenticated' };
  }

  const bucket = STORAGE_BUCKETS[bucketKey];
  const path = buildObjectPath(user.id, validation.extension);

  const { error } = await supabase.storage.from(bucket.name).upload(path, file as File, {
    contentType: validation.mimeType,
    // Never overwrite: a random path collision is a bug, not a replacement.
    upsert: false,
    cacheControl: bucket.public ? '3600' : 'no-store',
  });

  if (error) {
    return { ok: false, error: 'upload.errors.storageRejected', detail: error.message };
  }

  return {
    ok: true,
    bucket: bucket.name,
    path,
    size: validation.size,
    mimeType: validation.mimeType,
  };
}

/**
 * Issues a short-lived signed URL for a private object.
 *
 * Callers MUST have already established that the viewer may see the parent
 * record (`canViewImpactMedia`). This function does not re-check: it is the
 * mechanism, not the policy. Keeping the two separate is what allows media to
 * follow a story's visibility instead of having its own, divergent rules.
 */
export async function createPrivateAssetUrl(
  bucketKey: StorageBucketKey,
  path: string,
  expiresInSeconds = 60,
): Promise<string | null> {
  const bucket = STORAGE_BUCKETS[bucketKey];
  if (bucket.public) {
    throw new Error(`Bucket "${bucket.name}" is public; use getPublicAssetUrl instead.`);
  }

  const admin = createAdminClient();
  const { data, error } = await admin.storage
    .from(bucket.name)
    .createSignedUrl(path, expiresInSeconds);

  if (error || !data) {
    console.error('[storage] failed to sign url', error?.message);
    return null;
  }

  return data.signedUrl;
}

/** Public bucket URL (avatars only). */
export async function getPublicAssetUrl(
  bucketKey: StorageBucketKey,
  path: string,
): Promise<string | null> {
  const bucket = STORAGE_BUCKETS[bucketKey];
  if (!bucket.public) {
    throw new Error(`Bucket "${bucket.name}" is private; use createPrivateAssetUrl instead.`);
  }
  const supabase = await createClient();
  const { data } = supabase.storage.from(bucket.name).getPublicUrl(path);
  return data.publicUrl ?? null;
}
