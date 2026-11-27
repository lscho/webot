// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { SessionListState } from '@webot/api-session-controller/client'
import type {
  AvailableControlApp, WorkspaceId, WorkspaceSnapshot, WorkspaceView,
} from '@webot/api-workspace-controller/client'
import type {} from '@webot/client-locale/client'
import { allowAllAccess, contextMenuHook, makeTranslate } from '@webot/client-test-runtime'
import { zh as commonZh } from '@webot/client-locale/src/locales/zh.ts'
import type { SessionStatusSnapshot } from '@webot/client-ui-session-status/client'
import { createSnapshotStore } from '@webot/client-store'
import { AppPickerModal } from '../src/client/AppPickerModal.tsx'
import { WorkspacePicker } from '../src/client/WorkspacePicker.tsx'
import type { WorkspacePickerProps } from '../src/client/contract/slots.ts'
import { zh } from '../src/client/locales.ts'

afterEach(cleanup)

const t: WorkspacePickerProps['t'] = makeTranslate(zh, commonZh)
const wid = (id: string) => id as WorkspaceId

const appsFixture: readonly AvailableControlApp[] = [
  {
    id: 'com.tencent.xinWeChat',
    name: '微信',
    bundleId: 'com.tencent.xinWeChat',
    path: '/Applications/WeChat.app',
    running: true,
    pid: 412,
    iconDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
  },
  {
    id: 'com.apple.Notes',
    name: '备忘录',
    bundleId: 'com.apple.Notes',
    path: '/System/Applications/Notes.app',
    running: false,
  },
]

const noPendingInteraction: SessionStatusSnapshot = new Map()
const sessions: SessionListState = { ids: [], byId: {}, phase: 'ready', projectionsBySession: {} }
function hook<T>(snapshot: T) {
  return function select<S>(selector: (state: T) => S): S { return selector(snapshot) }
}

describe('AppPickerModal', () => {
  it('scans apps, filters by query, allows custom project title, and creates app project', async () => {
    const listAvailableApps = vi.fn(async () => appsFixture)
    const onCreateAppWorkspace = vi.fn(async () => {})
    const onChooseFolder = vi.fn()
    const onAppsLoaded = vi.fn()

    render(
      <AppPickerModal
        t={t}
        open
        folderFallbackAvailable
        listAvailableApps={listAvailableApps}
        onAppsLoaded={onAppsLoaded}
        onCreateAppWorkspace={onCreateAppWorkspace}
        onChooseFolder={onChooseFolder}
        onClose={vi.fn()}
      />,
    )

    await waitFor(() => {
      expect(screen.getByRole('option', { name: /微信/ })).toBeTruthy()
    })
    expect(onAppsLoaded).toHaveBeenCalledWith(appsFixture)

    fireEvent.change(screen.getByRole('textbox', { name: '搜索应用名称或 Bundle ID' }), {
      target: { value: 'Notes' },
    })
    expect(screen.queryByRole('option', { name: /微信/ })).toBeNull()
    const notesOption = screen.getByRole('option', { name: /备忘录/ })
    fireEvent.click(notesOption)

    fireEvent.change(screen.getByLabelText('项目名称'), { target: { value: 'Daily Notes' } })
    fireEvent.click(screen.getByRole('button', { name: '创建控制项目' }))

    await waitFor(() => {
      expect(onCreateAppWorkspace).toHaveBeenCalledWith({
        app: appsFixture[1],
        title: 'Daily Notes',
      })
    })

    fireEvent.click(screen.getByRole('button', { name: '选择本地文件夹…' }))
    expect(onChooseFolder).toHaveBeenCalledTimes(1)
  })
})

describe('WorkspacePicker app picker integration', () => {
  it('opens AppPickerModal on empty hero click and falls back to directory flow when requested', async () => {
    const anchor = document.createElement('button')
    anchor.getBoundingClientRect = () => ({
      top: 10, left: 20, width: 30, height: 40, right: 50, bottom: 50,
      x: 20, y: 10, toJSON: () => ({}),
    })
    document.body.appendChild(anchor)

    const createdWorkspace: WorkspaceView = {
      workspaceId: wid('app-notes'),
      path: '/Users/u/.webot/projects/Notes',
      title: '备忘录',
      targetApp: { id: 'com.apple.Notes', name: '备忘录', bundleId: 'com.apple.Notes' },
      sessionIds: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    }
    const listAvailableApps = vi.fn(async () => appsFixture)
    const createAppWorkspace = vi.fn(async () => createdWorkspace)
    const appIcons = createSnapshotStore<Readonly<Record<string, string>>>({})
    const onPick = vi.fn()
    const onClose = vi.fn()
    const openFlowStates: boolean[] = []

    const emptySnapshot: WorkspaceSnapshot = {
      items: [],
      archivedSessionIds: [],
      pinnedSessionIds: [],
      state: 'idle',
      phase: 'ready',
      error: null,
    }

    render(
      <WorkspacePicker
        t={t}
        open
        anchorRef={{ current: anchor }}
        useWorkspaces={hook(emptySnapshot)}
        useSessions={hook(sessions)}
        useSessionStatus={hook(noPendingInteraction)}
        useSessionRetainInfo={() => undefined}
        useContextMenu={contextMenuHook()}
        useResource={() => ({ status: 'none', value: undefined, failure: undefined, reload: () => {} })}
        usePanelInfo={selector => selector({ activePanelId: null })}
        useDirectoryFlow={hook(true)}
        {...allowAllAccess}
        createWorkspace={vi.fn()}
        listAvailableApps={listAvailableApps}
        createAppWorkspace={createAppWorkspace}
        appIcons={appIcons}
        renderSlot={(_name, owner) => {
          if (typeof owner === 'object' && owner !== null && 'open' in owner && typeof owner.open === 'boolean') {
            openFlowStates.push(owner.open)
          }
          return null
        }}
        onPick={onPick}
        onClose={onClose}
      />,
    )

    await waitFor(() => {
      expect(screen.getByRole('dialog', { name: '选择要控制的应用' })).toBeTruthy()
    })
    expect(openFlowStates.at(-1)).toBe(false)

    await waitFor(() => {
      expect(screen.getByRole('option', { name: /微信/ })).toBeTruthy()
    })

    fireEvent.click(screen.getByRole('button', { name: '创建控制项目' }))
    await waitFor(() => {
      expect(createAppWorkspace).toHaveBeenCalledWith({ app: appsFixture[0], title: '微信' })
      expect(onPick).toHaveBeenCalledWith(wid('app-notes'))
    })

    anchor.remove()
  })
})
