/** Filesystem ownership for the Electron-managed desktop installation. */

import { join } from 'node:path'
import { resolveWebotHome } from '@webot/home-paths'

/** Stable desktop installation paths under the shared Harness home. */
export interface DesktopPaths {
  readonly profile: string
  readonly lock: string
}

/**
 * Resolve every Electron-owned path without changing the shared data roots.
 * @param webotHome - Harness home shared with npm-installed webot.
 * @returns immutable desktop path set.
 */
export function resolveDesktopPaths(webotHome: string = resolveWebotHome()): DesktopPaths {
  return {
    profile: join(webotHome, 'profiles', 'desktop'),
    lock: join(webotHome, 'profiles', 'desktop', 'lock'),
  }
}
