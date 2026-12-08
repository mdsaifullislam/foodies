import { requirePermissionFrom, type EffectiveAccess } from './engine';

/** Guard wrapper testable with an injected access loader (used by tests; the
 *  server version in auth.ts uses the session-cookie loader). */
export async function requirePermissionWith(loader: () => Promise<EffectiveAccess | null>, key: string): Promise<EffectiveAccess> {
  return requirePermissionFrom(await loader(), key);
}
