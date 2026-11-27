import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { AvailableControlApp } from '@webot/api-workspace-controller/client'
import {
  Button,
  IconLayersOutlineRegular,
  IconRefreshOutlineRegular,
  IconSearchOutlineRegular,
  Input,
  Modal,
} from '@webot/client-ui-primitives'
import { TextSearchIndex } from '@webot/util-text-search'
import clsx from 'clsx'
import type { WorkspacePickerProps } from './contract/slots.ts'
import css from './AppPickerModal.module.css'

export interface AppPickerModalProps {
  /** Locale translation helper from `ui-workspace`. */
  t: WorkspacePickerProps['t']
  /** Whether the modal is open. */
  open: boolean
  /** Disable duplicate submission while creation is in flight. */
  busy?: boolean | undefined
  /** Whether a secondary directory picker flow is available in this composition. */
  folderFallbackAvailable: boolean
  /** Query running and installed applications on the host. */
  listAvailableApps: (signal?: AbortSignal) => Promise<readonly AvailableControlApp[]>
  /** Update shared app-icon cache whenever applications load. */
  onAppsLoaded?: ((apps: readonly AvailableControlApp[]) => void) | undefined
  /** Create and open a managed project Workspace bound to the selected app. */
  onCreateAppWorkspace: (input: { app: AvailableControlApp; title?: string }) => Promise<void>
  /** Fall back to the directory picker flow. */
  onChooseFolder?: (() => void) | undefined
  /** Dismiss modal without creating a project. */
  onClose: () => void
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function defaultSelectedApp(apps: readonly AvailableControlApp[]): AvailableControlApp | undefined {
  return apps[0]
}

/** Modal allowing users to choose a target application to create a new control project. */
export function AppPickerModal({
  t,
  open,
  busy = false,
  folderFallbackAvailable,
  listAvailableApps,
  onAppsLoaded,
  onCreateAppWorkspace,
  onChooseFolder,
  onClose,
}: AppPickerModalProps) {
  const titleInputId = useId()
  const [apps, setApps] = useState<readonly AvailableControlApp[]>([])
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState<string | undefined>(undefined)
  const [projectTitle, setProjectTitle] = useState('')
  const [titleEdited, setTitleEdited] = useState(false)
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)
  const [reloadTick, setReloadTick] = useState(0)
  const searchRef = useRef<HTMLInputElement>(null)

  const titleEditedRef = useRef(titleEdited)
  titleEditedRef.current = titleEdited
  const onAppsLoadedRef = useRef(onAppsLoaded)
  onAppsLoadedRef.current = onAppsLoaded

  useEffect(() => {
    if (!open) {
      setQuery('')
      setCreateError(null)
      setTitleEdited(false)
      return
    }
    const controller = new AbortController()
    setLoading(true)
    setLoadError(null)
    listAvailableApps(controller.signal)
      .then((loaded) => {
        if (controller.signal.aborted) return
        setApps(loaded)
        setLoading(false)
        onAppsLoadedRef.current?.(loaded)
        const first = defaultSelectedApp(loaded)
        setSelectedId((prev) => {
          const retained = prev !== undefined ? loaded.find(app => app.id === prev) : undefined
          const chosen = retained ?? first
          if (chosen && !titleEditedRef.current) {
            setProjectTitle(chosen.name)
          }
          return chosen?.id
        })
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        setLoading(false)
        setLoadError(errorMessage(error))
      })
    return () => {
      controller.abort()
    }
  }, [open, listAvailableApps, reloadTick])

  const searchIndex = useMemo(
    () => new TextSearchIndex(apps, app => ({
      fuzzy: [app.name],
      substring: [app.bundleId ?? '', app.path ?? '', app.id],
    })),
    [apps],
  )

  const filteredApps = useMemo(
    () => (query.trim() === '' ? apps : searchIndex.search(query)),
    [apps, query, searchIndex],
  )

  const selectedApp = useMemo(
    () => apps.find(app => app.id === selectedId) ?? filteredApps[0],
    [apps, selectedId, filteredApps],
  )

  const selectApp = useCallback((app: AvailableControlApp): void => {
    setSelectedId(app.id)
    setCreateError(null)
    if (!titleEdited) {
      setProjectTitle(app.name)
    }
  }, [titleEdited])

  const submitApp = useCallback(async (app: AvailableControlApp | undefined, customTitle?: string): Promise<void> => {
    if (!app || creating || busy) return
    setCreating(true)
    setCreateError(null)
    try {
      const trimmedTitle = (customTitle ?? projectTitle).trim()
      await onCreateAppWorkspace({
        app,
        ...(trimmedTitle.length > 0 ? { title: trimmedTitle } : {}),
      })
      setCreating(false)
    } catch (error: unknown) {
      setCreating(false)
      setCreateError(errorMessage(error))
    }
  }, [busy, creating, onCreateAppWorkspace, projectTitle])

  const submitting = creating || busy

  return (
    <Modal
      open={open}
      onClose={() => { if (!submitting) onClose() }}
      title={t('appPicker.title')}
      description={t('appPicker.description')}
      closeLabel={t('close')}
      className={clsx(css.dialog)}
      contentClassName={clsx(css.content)}
      footer={(
        <div className={css.footer}>
          {folderFallbackAvailable && onChooseFolder && (
            <Button
              variant="outline"
              size="sm"
              disabled={submitting}
              onClick={onChooseFolder}
            >
              {t('appPicker.chooseFolder')}
            </Button>
          )}
          <div className={css.footerActions}>
            <Button variant="outline" disabled={submitting} onClick={onClose}>
              {t('cancel')}
            </Button>
            <Button
              variant="primary"
              disabled={submitting || selectedApp === undefined}
              onClick={() => { void submitApp(selectedApp) }}
            >
              {submitting ? t('appPicker.creating') : t('appPicker.create')}
            </Button>
          </div>
        </div>
      )}
    >
      <div className={css.body}>
        <div className={css.toolbar}>
          <Input
            ref={searchRef}
            data-modal-autofocus=""
            className={clsx(css.searchInput)}
            icon={<IconSearchOutlineRegular size={16} />}
            value={query}
            onChange={(e) => { setQuery(e.target.value) }}
            placeholder={t('appPicker.search')}
            aria-label={t('appPicker.search')}
            disabled={submitting}
          />
          <Button
            variant="outline"
            size="sm"
            icon={<IconRefreshOutlineRegular size={14} />}
            aria-label={t('appPicker.refresh')}
            title={t('appPicker.refresh')}
            disabled={loading || submitting}
            onClick={() => { setReloadTick(n => n + 1) }}
          />
        </div>

        <div className={css.list} role="listbox" aria-label={t('appPicker.title')}>
          {loading && apps.length === 0 ? (
            <div className={css.stateBox} role="status">{t('appPicker.loading')}</div>
          ) : loadError !== null && apps.length === 0 ? (
            <div className={css.stateBox} role="alert">
              <span>{t('appPicker.loadFailed', { message: loadError })}</span>
              <Button variant="outline" size="sm" onClick={() => { setReloadTick(n => n + 1) }}>
                {t('appPicker.retry')}
              </Button>
            </div>
          ) : apps.length === 0 ? (
            <div className={css.stateBox}>{t('appPicker.empty')}</div>
          ) : filteredApps.length === 0 ? (
            <div className={css.stateBox}>{t('appPicker.noMatches')}</div>
          ) : (
            filteredApps.map((app) => {
              const selected = selectedApp?.id === app.id
              const secondaryText = app.bundleId ?? app.path ?? app.id
              return (
                <button
                  key={app.id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  disabled={submitting}
                  className={clsx(css.appRow, selected && css.appRowSelected)}
                  onClick={() => { selectApp(app) }}
                  onDoubleClick={() => {
                    selectApp(app)
                    const chosenTitle = titleEdited ? projectTitle : app.name
                    void submitApp(app, chosenTitle)
                  }}
                >
                  <span className={css.appIconWrap} aria-hidden="true">
                    {app.iconDataUrl
                      ? <img className={css.appIcon} src={app.iconDataUrl} alt="" />
                      : <IconLayersOutlineRegular size={16} />}
                  </span>
                  <span className={css.appMeta}>
                    <span className={css.appTitleRow}>
                      <span className={css.appName}>{app.name}</span>
                      {app.running && (
                        <span className={css.appRunningBadge}>
                          <span className={css.appRunningDot} />
                          {t('appPicker.running')}
                        </span>
                      )}
                    </span>
                    <span className={css.appSub}>{secondaryText}</span>
                  </span>
                </button>
              )
            })
          )}
        </div>

        <div className={css.nameField}>
          <label className={css.nameLabel} htmlFor={titleInputId}>
            {t('appPicker.projectName')}
          </label>
          <Input
            id={titleInputId}
            value={projectTitle}
            placeholder={t('appPicker.projectNamePlaceholder')}
            disabled={submitting}
            onChange={(e) => {
              setTitleEdited(true)
              setProjectTitle(e.target.value)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && selectedApp !== undefined && !submitting) {
                e.preventDefault()
                void submitApp(selectedApp)
              }
            }}
          />
        </div>

        {createError !== null && (
          <div className={css.errorBanner} role="alert">
            {t('appPicker.createFailed', { message: createError })}
          </div>
        )}
      </div>
    </Modal>
  )
}
