// @vitest-environment jsdom
/**
 * Integration coverage verifying clicking "插件管理" inside Settings switches
 * inline to the shared `PluginManagerPage` (`surface: 'settings'`) without
 * closing Settings, while deduplicating overlays against the background main panel.
 */
import { useState, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { LocaleRuntime } from '@webot/client-locale/client'
import type { ClientEntryState } from '@webot/client-modules/client'
import { createSnapshotStore } from '@webot/client-store'
import { SlotTestRuntime, usePinnedBrowserLanguages } from '@webot/client-test-runtime'
import type { ILayout } from '@webot/client-ui-layout/client'
import * as settingsPlugin from '@webot/client-ui-settings/client'
import type { PropsRenderSlots, PropsRuntime } from '@webot/client-ui-slots'
import { resolveSlotLabel } from '@webot/client-ui-slots'
import { apply, inject, PANEL_ID } from '../src/client/index.ts'
import { PluginManagerPage } from '../src/client/PluginManagerPage.tsx'

usePinnedBrowserLanguages('zh-CN')

let runtime: SlotTestRuntime | undefined
let fontsDescriptor: PropertyDescriptor | undefined

beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} })
  fontsDescriptor = Object.getOwnPropertyDescriptor(document, 'fonts')
  Object.defineProperty(document, 'fonts', { configurable: true, value: new EventTarget() })
})

afterEach(async () => {
  cleanup()
  await runtime?.dispose()
  runtime = undefined
  if (fontsDescriptor === undefined) Reflect.deleteProperty(document, 'fonts')
  else Object.defineProperty(document, 'fonts', fontsDescriptor)
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('Plugins section inline Settings integration', () => {
  it('switches inline inside Settings without closing it and deduplicates portals with main', async () => {
    const rt = await SlotTestRuntime.create()
    runtime = rt

    const locale = new LocaleRuntime(rt.ctx)
    locale.setLocale('zh')
    rt.ctx.provide('locale', locale)
    rt.slots.installLocale(locale)

    const clientSync = createSnapshotStore<ClientEntryState>({ syncing: false, failures: [] })
    rt.ctx.provide('modules', {
      entries: {
        state: clientSync,
        retry: vi.fn(async () => {}),
      },
    })

    const selectPanel = vi.fn()
    const layout: ILayout = {
      panelInfo: rt.panelInfo,
      selectPanel,
      beginNavigation: () => new AbortController().signal,
      toggleSidebar: vi.fn(),
      openRightbar: vi.fn(),
      closeRightbar: vi.fn(),
    }
    rt.ctx.provide('layout', layout)

    rt.remote.provideNamespaces({
      settings: {
        describe: vi.fn(async () => ({
          ok: true as const,
          value: { writable: true, hasDocument: true, namespaces: [] },
        })),
      },
      pluginInventory: {
        list: vi.fn(async () => ({
          ok: true as const,
          value: { entries: [], managementAvailable: true },
        })),
      },
      pluginRegistryProbe: {
        fastest: vi.fn(async () => ({ ok: true as const, value: null })),
      },
      pluginManager: {
        listBundles: vi.fn(async () => ({ ok: true as const, value: [] })),
        listPlugins: vi.fn(async () => ({ ok: true as const, value: [] })),
        registries: vi.fn(async () => ({
          ok: true as const,
          value: { registry: null, fallbackRegistries: [], resolved: null },
        })),
      },
    })

    const closeSettings = vi.fn()

    function SettingsHostShell({
      renderSlot,
    }: PropsRuntime<'root'> & PropsRenderSlots<'main' | 'settings.section'>): ReactNode {
      const [open, setOpen] = useState(true)
      const [activeSection, setActiveSection] = useState<'general' | typeof PANEL_ID>('general')
      const sectionEntry = rt.slots.entries('settings.section').find(entry => entry.options.id === PANEL_ID)
      const pluginsTabLabel = resolveSlotLabel(sectionEntry?.options.label) ?? PANEL_ID

      const handleClose = (): void => {
        closeSettings()
        setOpen(false)
      }

      return (
        <div>
          <div data-testid="background-main">
            {renderSlot('main', {}, { entryKey: PANEL_ID })}
          </div>
          {open ? (
            <div data-testid="settings-shell">
              <nav aria-label="设置导航">
                <button type="button" onClick={() => { setActiveSection('general') }}>
                  通用设置
                </button>
                <button type="button" onClick={() => { setActiveSection(PANEL_ID) }}>
                  {pluginsTabLabel}
                </button>
              </nav>
              <div data-testid="settings-content">
                {activeSection === 'general'
                  ? <div data-testid="general-section">general-content</div>
                  : renderSlot('settings.section', { close: handleClose }, { only: activeSection })}
              </div>
            </div>
          ) : null}
        </div>
      )
    }

    await rt.root.declare({
      'main': { kind: 'keyed', scope: 'root' },
      'shell.overlay': { kind: 'list', scope: 'root' },
      'sidebar.panellist': { kind: 'list', scope: 'root' },
      'settings.section': { kind: 'list', scope: 'root' },
    }, SettingsHostShell)

    await rt.mount(settingsPlugin)
    await rt.mount({ inject: [...inject], apply })

    const view = rt.renderRoot()

    // The root Factory definition is registered with PluginManagerPage.
    expect(rt.factoryOf('plugins.page').component).toBe(PluginManagerPage)

    // Initially Settings is open on General; background main holds surface="main".
    expect(screen.getByTestId('settings-shell')).toBeTruthy()
    expect(screen.getByTestId('general-section')).toBeTruthy()
    await waitFor(() => {
      const mainSurface = within(screen.getByTestId('background-main')).getByText('安装、启用和配置插件')
      expect(mainSurface.closest('[data-plugin-panel]')?.getAttribute('data-plugin-surface')).toBe('main')
    })

    // Click "插件管理" inside Settings: Settings stays open and switches inline.
    fireEvent.click(screen.getByRole('button', { name: '插件管理' }))

    expect(closeSettings).not.toHaveBeenCalled()
    expect(screen.getByTestId('settings-shell')).toBeTruthy()
    expect(screen.queryByTestId('general-section')).toBeNull()

    let settingsPanel: HTMLElement | null = null
    await waitFor(() => {
      const settingsContent = screen.getByTestId('settings-content')
      settingsPanel = settingsContent.querySelector('[data-plugin-panel]')
      expect(settingsPanel).not.toBeNull()
      expect(settingsPanel?.getAttribute('data-plugin-surface')).toBe('settings')
      expect(within(settingsContent).getByText('安装、启用和配置插件')).toBeTruthy()
    })

    // Opening the install dialog inside Settings mounts only ONE dialog portal (main suppresses its copy).
    const settingsScope = within(screen.getByTestId('settings-content'))
    fireEvent.click(settingsScope.getByRole('button', { name: '添加插件' }))
    await waitFor(() => {
      expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1)
    })

    // Switching back to General leaves only the main surface owning the active dialog overlay.
    fireEvent.click(screen.getByRole('button', { name: '通用设置' }))
    await act(async () => {
      await Promise.resolve()
    })
    expect(screen.getByTestId('general-section')).toBeTruthy()
    expect(screen.getByTestId('settings-content').querySelector('[data-plugin-panel]')).toBeNull()
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1)
    expect(view.container.querySelector('[data-plugin-surface="main"]')).not.toBeNull()
    expect(selectPanel).not.toHaveBeenCalled()
  })
})
