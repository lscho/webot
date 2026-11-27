/** Inline Settings and main-panel host wrappers for the shared Plugin Manager Factory. */
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import type { SnapshotStore } from '@webot/client-store'
import type { InjectFace, PropsLocale, PropsRenderFactories, PropsRuntime, PropsStore } from '@webot/client-ui-slots'
// Type-only: `settings.section` and `plugins.page` declarations.
import type {} from '@webot/client-ui-settings/client'
import { createNavigationStore } from './navigation-store.ts'
import type { PluginsPageFactoryProps } from './slot-contract.ts'

/** Injected overlay coordinator shared with the `plugins` Settings section. */
export interface PluginsSettingsSectionInjected {
  /** Marks the inline Settings plugin page active so background panels suppress duplicate portals. */
  readonly settingsPluginsActive: SnapshotStore<boolean>
}

/** Full component props for the inline Settings Plugin Manager section. */
export type PluginsSettingsSectionProps =
  PropsRuntime<'settings.section'>
  & PropsRenderFactories
  & InjectFace<PluginsSettingsSectionInjected>

/** Render the shared Plugin Manager inline inside the Settings dialog without closing it. */
export function PluginsSettingsSection({
  renderFactorySlot,
  settingsPluginsActive,
}: PluginsSettingsSectionProps): ReactNode {
  const [navigation] = useState(() => createNavigationStore().create())
  const snapshot = useSyncExternalStore(
    listener => navigation.subscribe(listener),
    () => navigation.getSnapshot(),
  )
  const useLocalNav: PluginsPageFactoryProps['useStore'] = selector => selector(snapshot)

  useEffect(() => {
    settingsPluginsActive.set(true)
    return () => { settingsPluginsActive.set(false) }
  }, [settingsPluginsActive])

  return renderFactorySlot('plugins.page', {
    surface: 'settings',
    useStore: useLocalNav,
    actions: navigation.actions,
  })
}

/** Full component props for the global sidebar `plugins` main panel wrapper. */
export type PluginsMainPanelProps =
  PropsRuntime<'main'>
  & PropsLocale<'pluginManager'>
  & PropsRenderFactories
  & PropsStore<ReturnType<typeof createNavigationStore>>

/** Render the shared Plugin Manager inside the global `plugins` main panel. */
export function PluginsMainPanel({ renderFactorySlot, useStore, actions }: PluginsMainPanelProps): ReactNode {
  return renderFactorySlot('plugins.page', {
    surface: 'main',
    useStore,
    actions,
  })
}
