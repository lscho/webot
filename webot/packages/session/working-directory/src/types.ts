/**
 * Import-free type declarations of the `workingDirectory` Session projection, for Client programs that read it.
 * @module @webot/working-directory/types
 */

import type {} from '@webot/session-projection/types'

declare module '@webot/session-projection/types' {
  interface SessionProjectionMap {
    /** Recorded directory of the Session for observations, or null when none is recorded. */
    workingDirectory: string | null
  }
}
