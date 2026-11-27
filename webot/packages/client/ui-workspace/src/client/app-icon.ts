import { useSyncExternalStore } from 'react'
import type { AvailableControlApp, WorkspaceTargetApp } from '@webot/api-workspace-controller/client'
import type { HostObservable } from '@webot/client-ui-slots'

const EMPTY_ICONS: Readonly<Record<string, string>> = {}
const NOOP_SUBSCRIBE = (): (() => void) => () => {}

/** Canonical lookup keys for indexing and resolving a desktop app's cached icon. */
export function appIconKeys(app: Pick<WorkspaceTargetApp, 'id' | 'bundleId' | 'path'>): string[] {
  const keys: string[] = []
  if (app.bundleId) keys.push(`bid:${app.bundleId.toLowerCase()}`)
  if (app.path) keys.push(`path:${app.path}`)
  if (app.id) keys.push(`id:${app.id}`)
  return keys
}

/** Merge newly discovered app icons into the cached icon map without unnecessary allocation. */
export function mergeLoadedAppIcons(
  current: Readonly<Record<string, string>>,
  apps: readonly AvailableControlApp[],
): Readonly<Record<string, string>> {
  let next: Record<string, string> | undefined
  for (const app of apps) {
    if (!app.iconDataUrl) continue
    for (const key of appIconKeys(app)) {
      if (current[key] === app.iconDataUrl) continue
      next ??= { ...current }
      next[key] = app.iconDataUrl
    }
  }
  return next ?? current
}

/** Look up a cached icon data URL for a bound workspace target application. */
export function resolveTargetAppIcon(
  icons: Readonly<Record<string, string>>,
  targetApp?: WorkspaceTargetApp,
): string | undefined {
  if (!targetApp) return undefined
  for (const key of appIconKeys(targetApp)) {
    const found = icons[key]
    if (found) return found
  }
  return undefined
}

/** Reactively subscribe to the full cached app-icon lookup table. */
export function useAppIconMap(
  appIcons: HostObservable<Readonly<Record<string, string>>> | undefined,
): Readonly<Record<string, string>> {
  return useSyncExternalStore(
    listener => (appIcons ? appIcons.subscribe(listener) : NOOP_SUBSCRIBE()),
    () => (appIcons ? appIcons.getSnapshot() : EMPTY_ICONS),
  )
}

/** Reactively read the cached icon URL for a Workspace's target app, if known. */
export function useAppIcon(
  appIcons: HostObservable<Readonly<Record<string, string>>> | undefined,
  targetApp: WorkspaceTargetApp | undefined,
): string | undefined {
  const snapshot = useAppIconMap(appIcons)
  return resolveTargetAppIcon(snapshot, targetApp)
}
