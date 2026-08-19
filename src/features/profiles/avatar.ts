import { publicEnv } from '@/lib/env';
import { STORAGE_BUCKETS } from '@/lib/validation/upload';

/**
 * Public URL for an avatar.
 *
 * Synchronous and dependency-free on purpose: the `avatars` bucket is public,
 * so the URL is a pure function of the object path and there is no reason for
 * a component that renders one to be async or to hold a Supabase client. Every
 * other bucket is private and must go through a signed URL instead — see
 * `createPrivateAssetUrl`.
 */
export function getPublicAvatarUrl(path: string | null | undefined): string | null {
  if (!path) return null;

  const base = publicEnv.NEXT_PUBLIC_SUPABASE_URL;
  if (!base) return null;

  const bucket = STORAGE_BUCKETS.avatars.name;
  return `${base.replace(/\/$/, '')}/storage/v1/object/public/${bucket}/${path}`;
}
