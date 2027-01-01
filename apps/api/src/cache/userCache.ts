import type { UserProfile } from '../services/user.service';
import { cacheTtl } from '../services/app-config.service';
import { Cache } from './Cache';
import { createCache } from './createCache';

let profiles: Cache<UserProfile> | null = null;

/** One instance, shared by every reader and invalidator. */
export function userProfileCache(): Cache<UserProfile> {
  profiles ??= createCache<UserProfile>('pf:user:profile:', { ttlMs: cacheTtl.user, max: 1000 });
  return profiles;
}
