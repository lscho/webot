// @vitest-environment jsdom
/** The Settings entry that renders the Plugin Manager inline inside Settings without closing it. */
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSnapshotStore } from '@webot/client-store'
import { PluginsMainPanel, PluginsSettingsSection, type PluginsMainPanelProps, type PluginsSettingsSectionProps } from '../src/client/PluginsSettingsSection.tsx'

afterEach(cleanup)

describe('PluginsSettingsSection', () => {
  it('renders the plugins.page factory inline inside Settings without closing Settings and updates settingsPluginsActive', () => {
    const close = vi.fn()
    const settingsPluginsActive = createSnapshotStore(false)
    const calls: Array<{ readonly name: string; readonly surface: string | undefined }> = []
    const renderFactorySlot = vi.fn((name: string, input: { readonly surface?: string }) => {
      calls.push({ name, surface: input.surface })
      return <div data-testid="inline-plugins">inline</div>
    })

    const props = {
      close,
      settingsPluginsActive,
      renderFactorySlot,
    } satisfies Partial<PluginsSettingsSectionProps>

    const { unmount } = render(<PluginsSettingsSection {...props as PluginsSettingsSectionProps} />)
    expect(close).not.toHaveBeenCalled()
    expect(settingsPluginsActive.getSnapshot()).toBe(true)
    expect(screen.getByTestId('inline-plugins')).toBeTruthy()
    expect(calls).toEqual([{ name: 'plugins.page', surface: 'settings' }])

    unmount()
    expect(settingsPluginsActive.getSnapshot()).toBe(false)
  })

  it('forwards main panel props with surface="main" in PluginsMainPanel', () => {
    const renderFactorySlot = vi.fn(() => <div data-testid="main-plugins">main</div>)
    const props = {
      renderFactorySlot,
      useStore: vi.fn() as never,
      actions: {} as never,
    } satisfies Partial<PluginsMainPanelProps>

    render(<PluginsMainPanel {...props as PluginsMainPanelProps} />)
    expect(screen.getByTestId('main-plugins')).toBeTruthy()
    expect(renderFactorySlot).toHaveBeenCalledWith('plugins.page', expect.objectContaining({ surface: 'main' }))
  })
})
